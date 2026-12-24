update departments set name = 'التصنيع', icon = '🛠️' where id = 'products';
insert into departments (id, name, icon, color, sort, parent) values
('mfg_finished','تصنيع منتج تام','📦','#5f3dc4',8,'products'), ('mfg_raw','تصنيع مواد خام','🧱','#5f3dc4',8,'products')
on conflict (id) do nothing;

create or replace function trade_access() returns boolean language sql stable security definer set search_path = public as
$$ select can_access('sales') or can_access('purchases') or can_access('stock') or can_access('stock_sales') or can_access('stock_purchases') or can_access('products') $$;

create table if not exists productions (id bigint generated always as identity primary key, dept_id text not null references departments, item_id bigint not null references items, qty numeric not null check (qty > 0), inputs jsonb not null, created_by uuid default auth.uid(), created_at timestamptz not null default now());
alter table productions enable row level security;
grant select on productions to authenticated;
drop policy if exists pr1 on productions; create policy pr1 on productions for select using (can_access(dept_id));

create or replace function produce(p_dept text, p_item bigint, p_qty numeric, p_inputs jsonb) returns void language plpgsql security definer set search_path = public as $$
declare pid bigint; kind text := case p_dept when 'mfg_finished' then 'finished' when 'mfg_raw' then 'raw' end;
begin
  if kind is null or not can_access(p_dept) then raise exception 'غير مسموح'; end if;
  if p_qty <= 0 or coalesce(jsonb_array_length(p_inputs), 0) = 0 then raise exception 'بيانات ناقصة'; end if;
  perform 1 from items where id = p_item or id in (select (x->>'item_id')::bigint from jsonb_array_elements(p_inputs) x) order by id for update;
  if not exists(select 1 from items where id = p_item and category = kind) then raise exception 'المنتج غير مناسب للقسم'; end if;
  if exists(select 1 from jsonb_array_elements(p_inputs) x where (x->>'qty')::numeric <= 0 or (x->>'item_id')::bigint = p_item
    or not exists(select 1 from items i where i.id = (x->>'item_id')::bigint and i.category = 'raw')) then raise exception 'خامة غير صحيحة'; end if;
  if exists(select 1 from jsonb_array_elements(p_inputs) x group by x->>'item_id'
    having sum((x->>'qty')::numeric) > coalesce((select sum(m.qty) from stock_moves m where m.item_id = (x->>'item_id')::bigint), 0))
  then raise exception 'رصيد الخامات لا يكفي'; end if;
  insert into productions (dept_id, item_id, qty, inputs) values (p_dept, p_item, p_qty, p_inputs) returning id into pid;
  insert into stock_moves (item_id, qty, note) select (x->>'item_id')::bigint, -(x->>'qty')::numeric, 'تصنيع #' || pid from jsonb_array_elements(p_inputs) x;
  insert into stock_moves (item_id, qty, note) values (p_item, p_qty, 'تصنيع #' || pid);
end $$;
revoke execute on function produce(text,bigint,numeric,jsonb) from public, anon;
grant execute on function produce(text,bigint,numeric,jsonb) to authenticated;
