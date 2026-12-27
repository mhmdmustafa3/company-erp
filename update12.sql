create table if not exists material_issues (id bigint generated always as identity primary key, dept_id text not null, item_id bigint not null references items, qty numeric not null check (qty > 0), inputs jsonb not null, status text not null default 'new' check (status in ('new','done')), created_at timestamptz not null default now());
alter table material_issues enable row level security;
grant select on material_issues to authenticated;
drop policy if exists mi1 on material_issues; create policy mi1 on material_issues for select using (trade_access());

-- أمر التصنيع يرسل إذن صرف للمخزن
create or replace function produce(p_dept text, p_item bigint, p_qty numeric, p_inputs jsonb) returns void language plpgsql security definer set search_path = public as $$
declare kind text := case p_dept when 'mfg_finished' then 'finished' when 'mfg_raw' then 'raw_mfg' end;
  material text := case p_dept when 'mfg_finished' then 'fin_mat' else 'raw' end;
begin
  if kind is null or not can_access(p_dept) then raise exception 'غير مسموح'; end if;
  if p_qty <= 0 or coalesce(jsonb_array_length(p_inputs), 0) = 0 then raise exception 'سجّل مكونات المنتج أولاً'; end if;
  if not exists(select 1 from items where id = p_item and category = kind) then raise exception 'المنتج غير مناسب للقسم'; end if;
  if exists(select 1 from jsonb_array_elements(p_inputs) x where (x->>'qty')::numeric <= 0
    or not exists(select 1 from items i where i.id = (x->>'item_id')::bigint and i.category = material)) then raise exception 'خامة من مخزن غير صحيح'; end if;
  insert into material_issues (dept_id, item_id, qty, inputs) values (p_dept, p_item, p_qty, p_inputs);
end $$;

create or replace function confirm_issue(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare r material_issues; pid bigint;
begin
  select * into r from material_issues where id = p_id for update;
  if r.id is null or r.status <> 'new' then raise exception 'الإذن اتنفذ قبل كده'; end if;
  if not can_access(wh_of(case r.dept_id when 'mfg_finished' then 'fin_mat' else 'raw' end)) then raise exception 'غير مسموح'; end if;
  perform 1 from items where id = r.item_id or id in (select (x->>'item_id')::bigint from jsonb_array_elements(r.inputs) x) order by id for update;
  if exists(select 1 from jsonb_array_elements(r.inputs) x group by x->>'item_id'
    having sum((x->>'qty')::numeric) > coalesce((select sum(m.qty) from stock_moves m where m.item_id = (x->>'item_id')::bigint), 0)) then raise exception 'رصيد الخامات لا يكفي'; end if;
  insert into productions (dept_id, item_id, qty, inputs) values (r.dept_id, r.item_id, r.qty, r.inputs) returning id into pid;
  insert into stock_moves (item_id, qty, note) select (x->>'item_id')::bigint, -(x->>'qty')::numeric, 'تصنيع #' || pid from jsonb_array_elements(r.inputs) x;
  insert into stock_moves (item_id, qty, note) values (r.item_id, r.qty, 'تصنيع #' || pid);
  update material_issues set status = 'done' where id = p_id;
end $$;
revoke execute on function confirm_issue(bigint) from public, anon;
grant execute on function confirm_issue(bigint) to authenticated;

-- إضافة وتعديل الأصناف للمخازن فقط
create or replace function wh_access() returns boolean language sql stable security definer set search_path = public as
$$ select can_access('stock') or can_access('rawstore') or can_access('stock_finished') or can_access('stock_fin_mat') or can_access('stock_raw') or can_access('stock_raw_mfg') $$;
drop policy if exists it2 on items; create policy it2 on items for insert with check (wh_access());
drop policy if exists it3 on items; create policy it3 on items for update using (wh_access());
create or replace function delete_item(p_item bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if not wh_access() then raise exception 'غير مسموح'; end if;
  if exists(select 1 from order_lines l join orders o on o.id = l.order_id where l.item_id = p_item and o.status = 'confirmed') then raise exception 'الصنف عليه أوامر مفتوحة'; end if;
  update items set archived = true, in_store = false, code = code || '~' || id where id = p_item and not archived;
end $$;

create or replace function notices() returns table (dept text, label text, total int) language sql stable security definer set search_path = public as $$
with s as (select i.category, i.reorder_level,
  coalesce((select sum(m.qty) from stock_moves m where m.item_id = i.id), 0) as on_hand,
  coalesce((select sum(l.qty) from order_lines l join orders o on o.id = l.order_id where l.item_id = i.id and o.kind = 'sale' and o.status = 'confirmed'), 0) as reserved
  from items i where not i.archived),
w as (select wh_of(i.category) as dept, o.kind, count(distinct o.id)::int as total from orders o join order_lines l on l.order_id = o.id join items i on i.id = l.item_id where o.status = 'confirmed' group by 1, 2),
done as (select count(*)::int as total from shipments where delivered_at > now() - interval '1 day')
select * from (
  select dept, case kind when 'sale' then 'أوامر بيع منتظرة الصرف' else 'أوامر شراء منتظرة الاستلام' end, total from w where can_access(dept)
  union all select wh_of(case dept_id when 'mfg_finished' then 'fin_mat' else 'raw' end), 'أذونات صرف للتصنيع', count(*)::int from material_issues where status = 'new' and can_access(wh_of(case dept_id when 'mfg_finished' then 'fin_mat' else 'raw' end)) group by 1
  union all select 'production', 'منتجات مطلوبة للبيع ورصيدها لا يكفي', count(*)::int from s where category in ('finished','raw_mfg') and reserved > on_hand and can_access('production')
  union all select case i.category when 'finished' then 'mfg_finished' else 'mfg_raw' end, 'طلبات إنتاج منتظرة', count(*)::int from prod_requests r join items i on i.id = r.item_id where r.status = 'new' and can_access('products') group by 1
  union all select 'purchases', 'أصناف وصلت حد إعادة الطلب', count(*)::int from s where category <> 'raw_mfg' and reorder_level > 0 and on_hand <= reorder_level and can_access('purchases')
  union all select 'shipping', 'شحنات جاهزة', count(*)::int from shipments where status = 'ready' and ship_staff()
  union all select 'drivers', 'شحنات في الطريق', count(*)::int from shipments where status = 'onway' and ship_staff()
  union all select 'shipping', 'تم توصيلها آخر 24 ساعة', total from done where ship_staff()
  union all select 'sales', 'تم توصيلها آخر 24 ساعة', total from done where can_access('sales')
  union all select 'stock_finished', 'شحنات وصلت للعملاء', total from done where can_access('stock_finished')
  union all select 'sales', 'طلبات جديدة من المتجر', count(*)::int from store_requests where kind = 'order' and status = 'new' and can_access('sales')
  union all select 'customers', 'طلبات واستفسارات العملاء', count(*)::int from store_requests where status = 'new' and store_staff()
) x(dept, label, total) where total > 0 $$;
