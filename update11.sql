update departments set name = 'مخزن منتج تصنيع مواد خام' where id = 'stock_raw_mfg';

create or replace function produce(p_dept text, p_item bigint, p_qty numeric, p_inputs jsonb) returns void language plpgsql security definer set search_path = public as $$
declare pid bigint;
  kind text := case p_dept when 'mfg_finished' then 'finished' when 'mfg_raw' then 'raw_mfg' end;
  material text := case p_dept when 'mfg_finished' then 'fin_mat' else 'raw' end;
begin
  if kind is null or not can_access(p_dept) then raise exception 'غير مسموح'; end if;
  if p_qty <= 0 or coalesce(jsonb_array_length(p_inputs), 0) = 0 then raise exception 'سجّل مكونات المنتج أولاً'; end if;
  perform 1 from items where id = p_item or id in (select (x->>'item_id')::bigint from jsonb_array_elements(p_inputs) x) order by id for update;
  if not exists(select 1 from items where id = p_item and category = kind) then raise exception 'المنتج غير مناسب للقسم'; end if;
  if exists(select 1 from jsonb_array_elements(p_inputs) x where (x->>'qty')::numeric <= 0
    or not exists(select 1 from items i where i.id = (x->>'item_id')::bigint and i.category = material)) then raise exception 'خامة من مخزن غير صحيح'; end if;
  if exists(select 1 from jsonb_array_elements(p_inputs) x group by x->>'item_id'
    having sum((x->>'qty')::numeric) > coalesce((select sum(m.qty) from stock_moves m where m.item_id = (x->>'item_id')::bigint), 0)) then raise exception 'رصيد الخامات لا يكفي'; end if;
  insert into productions (dept_id, item_id, qty, inputs) values (p_dept, p_item, p_qty, p_inputs) returning id into pid;
  insert into stock_moves (item_id, qty, note) select (x->>'item_id')::bigint, -(x->>'qty')::numeric, 'تصنيع #' || pid from jsonb_array_elements(p_inputs) x;
  insert into stock_moves (item_id, qty, note) values (p_item, p_qty, 'تصنيع #' || pid);
end $$;

create or replace function run_request(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare r prod_requests; cat text;
begin
  select * into r from prod_requests where id = p_id for update;
  if r.id is null or r.status <> 'new' then raise exception 'الطلب اتنفذ قبل كده'; end if;
  select category into cat from items where id = r.item_id;
  perform produce(case cat when 'finished' then 'mfg_finished' else 'mfg_raw' end, r.item_id, r.qty,
    (select coalesce(jsonb_agg(jsonb_build_object('item_id', b.material_id, 'qty', b.qty * r.qty, 'name', i.name)), '[]') from boms b join items i on i.id = b.material_id where b.product_id = r.item_id));
  update prod_requests set status = 'done' where id = p_id;
end $$;

create or replace function notices() returns table (dept text, label text, total int) language sql stable security definer set search_path = public as $$
with s as (select i.category, i.reorder_level,
  coalesce((select sum(m.qty) from stock_moves m where m.item_id = i.id), 0) as on_hand,
  coalesce((select sum(l.qty) from order_lines l join orders o on o.id = l.order_id where l.item_id = i.id and o.kind = 'sale' and o.status = 'confirmed'), 0) as reserved
  from items i where not i.archived),
w as (select wh_of(i.category) as dept, o.kind, count(distinct o.id)::int as total from orders o join order_lines l on l.order_id = o.id join items i on i.id = l.item_id where o.status = 'confirmed' group by 1, 2)
select * from (
  select dept, case kind when 'sale' then 'أوامر بيع منتظرة الصرف' else 'أوامر شراء منتظرة الاستلام' end, total from w where can_access(dept)
  union all select 'production', 'منتجات مطلوبة للبيع ورصيدها لا يكفي', count(*)::int from s where category in ('finished','raw_mfg') and reserved > on_hand and can_access('production')
  union all select case i.category when 'finished' then 'mfg_finished' else 'mfg_raw' end, 'طلبات إنتاج منتظرة', count(*)::int from prod_requests r join items i on i.id = r.item_id where r.status = 'new' and can_access('products') group by 1
  union all select 'products', 'طلبات إنتاج منتظرة', count(*)::int from prod_requests where status = 'new' and can_access('products')
  union all select 'purchases', 'خامات وصلت حد إعادة الطلب', count(*)::int from s where category in ('raw','fin_mat') and reorder_level > 0 and on_hand <= reorder_level and can_access('purchases')
  union all select 'shipping', 'شحنات جاهزة', count(*)::int from shipments where status = 'ready' and ship_staff()
  union all select 'drivers', 'شحنات في الطريق', count(*)::int from shipments where status = 'onway' and ship_staff()
  union all select 'sales', 'طلبات جديدة من المتجر', count(*)::int from store_requests where kind = 'order' and status = 'new' and can_access('sales')
  union all select 'customers', 'طلبات واستفسارات العملاء', count(*)::int from store_requests where status = 'new' and store_staff()
) x(dept, label, total) where total > 0 $$;
