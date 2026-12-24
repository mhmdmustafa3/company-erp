insert into departments (id, name, icon, color, sort, parent) values
('sales','المبيعات','💰','#0b7285',3,null), ('purchases','المشتريات','🛒','#9c36b5',3,null),
('stock_sales','مخازن: أوامر البيع','📤','#7c5c2e',13,'stock'), ('stock_purchases','مخازن: المشتريات','🛒','#7c5c2e',13,'stock')
on conflict (id) do nothing;

create table if not exists items (id bigint generated always as identity primary key, code text not null unique, name text not null, unit text not null default 'قطعة', reorder_level numeric not null default 0 check (reorder_level >= 0));
create table if not exists orders (id bigint generated always as identity primary key, kind text not null check (kind in ('sale','purchase')), partner text not null, note text, status text not null default 'confirmed' check (status in ('confirmed','done','cancelled')), created_by uuid default auth.uid(), created_at timestamptz not null default now(), done_by uuid, done_at timestamptz);
create table if not exists order_lines (id bigint generated always as identity primary key, order_id bigint not null references orders on delete cascade, item_id bigint not null references items, qty numeric not null check (qty > 0), price numeric not null default 0 check (price >= 0));
create table if not exists stock_moves (id bigint generated always as identity primary key, item_id bigint not null references items, qty numeric not null, order_id bigint references orders, note text, created_by uuid default auth.uid(), created_at timestamptz not null default now());
alter table items enable row level security;
alter table orders enable row level security;
alter table order_lines enable row level security;
alter table stock_moves enable row level security;

create or replace function trade_access() returns boolean language sql stable security definer set search_path = public as
$$ select can_access('sales') or can_access('purchases') or can_access('stock') or can_access('stock_sales') or can_access('stock_purchases') $$;
grant select, insert on items to authenticated;
grant select on orders, order_lines, stock_moves to authenticated;
drop policy if exists it1 on items; create policy it1 on items for select using (trade_access());
drop policy if exists it2 on items; create policy it2 on items for insert with check (can_access('stock') or can_access('purchases') or can_access('sales'));
drop policy if exists or1 on orders; create policy or1 on orders for select using (
  (kind = 'sale' and (can_access('sales') or can_access('stock_sales'))) or (kind = 'purchase' and (can_access('purchases') or can_access('stock_purchases'))));
drop policy if exists ol1 on order_lines; create policy ol1 on order_lines for select using (exists(select 1 from orders o where o.id = order_id));
drop policy if exists sm1 on stock_moves; create policy sm1 on stock_moves for select using (can_access('stock'));

create or replace function inventory() returns table (id bigint, code text, name text, unit text, reorder_level numeric, on_hand numeric, reserved numeric, incoming numeric)
language sql stable security definer set search_path = public as $$
select i.id, i.code, i.name, i.unit, i.reorder_level,
  coalesce((select sum(m.qty) from stock_moves m where m.item_id = i.id), 0),
  coalesce((select sum(l.qty) from order_lines l join orders o on o.id = l.order_id where l.item_id = i.id and o.kind = 'sale' and o.status = 'confirmed'), 0),
  coalesce((select sum(l.qty) from order_lines l join orders o on o.id = l.order_id where l.item_id = i.id and o.kind = 'purchase' and o.status = 'confirmed'), 0)
from items i where trade_access() order by i.code $$;

create or replace function create_order(p_kind text, p_partner text, p_note text, p_lines jsonb) returns bigint language plpgsql security definer set search_path = public as $$
declare oid bigint;
begin
  if p_kind not in ('sale','purchase') or not can_access(case p_kind when 'sale' then 'sales' else 'purchases' end) then raise exception 'غير مسموح'; end if;
  if trim(p_partner) = '' or coalesce(jsonb_array_length(p_lines), 0) = 0 then raise exception 'بيانات ناقصة'; end if;
  insert into orders (kind, partner, note) values (p_kind, trim(p_partner), p_note) returning id into oid;
  insert into order_lines (order_id, item_id, qty, price)
  select oid, (l->>'item_id')::bigint, (l->>'qty')::numeric, (l->>'price')::numeric from jsonb_array_elements(p_lines) l;
  return oid;
end $$;

create or replace function complete_order(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  select * into o from orders where id = p_id for update;
  if o.id is null or not can_access(case o.kind when 'sale' then 'stock_sales' else 'stock_purchases' end) then raise exception 'غير مسموح'; end if;
  if o.status <> 'confirmed' then raise exception 'الأمر اتنفذ أو اتلغى قبل كده'; end if;
  perform 1 from items where id in (select item_id from order_lines where order_id = p_id) order by id for update;
  if o.kind = 'sale' and exists(
    select 1 from order_lines l where l.order_id = p_id group by l.item_id
    having sum(l.qty) > coalesce((select sum(m.qty) from stock_moves m where m.item_id = l.item_id), 0))
  then raise exception 'الرصيد لا يكفي'; end if;
  insert into stock_moves (item_id, qty, order_id) select item_id, case o.kind when 'sale' then -qty else qty end, p_id from order_lines where order_id = p_id;
  update orders set status = 'done', done_by = auth.uid(), done_at = now() where id = p_id;
end $$;

create or replace function cancel_order(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  update orders set status = 'cancelled' where id = p_id and status = 'confirmed' and can_access(case kind when 'sale' then 'sales' else 'purchases' end);
  if not found then raise exception 'لا يمكن الإلغاء'; end if;
end $$;

create or replace function adjust_stock(p_item bigint, p_qty numeric, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not can_access('stock') then raise exception 'غير مسموح'; end if;
  perform 1 from items where id = p_item for update;
  if coalesce((select sum(qty) from stock_moves where item_id = p_item), 0) + p_qty < 0 then raise exception 'الرصيد لا يمكن يبقى بالسالب'; end if;
  insert into stock_moves (item_id, qty, note) values (p_item, p_qty, p_note);
end $$;
revoke execute on function inventory(), create_order(text,text,text,jsonb), complete_order(bigint), cancel_order(bigint), adjust_stock(bigint,numeric,text) from public, anon;
grant execute on function inventory(), create_order(text,text,text,jsonb), complete_order(bigint), cancel_order(bigint), adjust_stock(bigint,numeric,text) to authenticated;
