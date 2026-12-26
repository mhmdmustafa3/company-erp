create table if not exists shipments (id bigint generated always as identity primary key, order_id bigint not null unique references orders, driver text, status text not null default 'ready' check (status in ('ready','onway','delivered')), receiver text, location text, created_at timestamptz not null default now(), delivered_at timestamptz);
alter table shipments enable row level security;
create or replace function ship_staff() returns boolean language sql stable security definer set search_path = public as $$ select can_access('shipping') or can_access('drivers') $$;
create or replace function new_shipment() returns trigger language plpgsql security definer set search_path = public as $$ begin insert into shipments (order_id) values (new.id) on conflict do nothing; return new; end $$;
drop trigger if exists order_ship on orders;
create trigger order_ship after update of status on orders for each row when (new.kind = 'sale' and new.status = 'done' and old.status = 'confirmed') execute function new_shipment();

create or replace function shipments_list() returns table (id bigint, order_id bigint, partner text, items text, driver text, status text, receiver text, location text, delivered_at timestamptz) language sql stable security definer set search_path = public as $$
select s.id, s.order_id, o.partner, (select string_agg(i.name || ' × ' || l.qty, '، ') from order_lines l join items i on i.id = l.item_id where l.order_id = o.id), s.driver, s.status, s.receiver, s.location, s.delivered_at
from shipments s join orders o on o.id = s.order_id where ship_staff() or can_access('sales') order by (s.status = 'delivered'), s.id desc limit 100 $$;
create or replace function ship_update(p_id bigint, p_status text, p_driver text, p_receiver text, p_location text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not ship_staff() then raise exception 'غير مسموح'; end if;
  if p_status = 'onway' and trim(coalesce(p_driver,'')) <> '' then
    update shipments set status = 'onway', driver = p_driver where id = p_id and status = 'ready';
  elsif p_status = 'delivered' and trim(coalesce(p_receiver,'')) <> '' then
    update shipments set status = 'delivered', receiver = p_receiver, location = p_location, delivered_at = now() where id = p_id and status = 'onway';
  else raise exception 'اكتب اسم السائق أو المستلم'; end if;
  if not found then raise exception 'حالة الشحنة اتغيرت'; end if;
end $$;

create or replace function notices() returns table (dept text, label text, total int) language sql stable security definer set search_path = public as $$
select * from (
  select 'stock_out', 'أوامر بيع منتظرة الصرف', count(*)::int from orders where kind = 'sale' and status = 'confirmed' and can_access('stock_sales')
  union all select 'stock_in', 'أوامر شراء منتظرة الاستلام', count(*)::int from orders where kind = 'purchase' and status = 'confirmed' and can_access('stock_purchases')
  union all select 'stock', 'أوامر منتظرة', count(*)::int from orders where status = 'confirmed' and can_access('stock')
  union all select 'shipping', 'شحنات جاهزة', count(*)::int from shipments where status = 'ready' and ship_staff()
  union all select 'drivers', 'شحنات في الطريق', count(*)::int from shipments where status = 'onway' and ship_staff()
  union all select 'sales', 'تم توصيلها آخر 24 ساعة', count(*)::int from shipments where delivered_at > now() - interval '1 day' and can_access('sales')
  union all select 'customers', 'طلبات واستفسارات العملاء', count(*)::int from store_requests where status = 'new' and store_staff()
) x(dept, label, total) where total > 0 $$;

alter table items add column if not exists image text;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('products','products',true,3145728,array['image/jpeg']) on conflict (id) do nothing;
drop policy if exists pi1 on storage.objects; create policy pi1 on storage.objects for insert to authenticated with check (bucket_id = 'products' and store_staff());
drop function if exists store_products(); drop function if exists store_admin();
create function store_products() returns table (id bigint, name text, unit text, price numeric, image text) language sql stable security definer set search_path = public as
$$ select id, name, unit, sale_price, image from items where in_store and sale_price > 0 and category = 'finished' order by id desc $$;
create function store_admin() returns table (id bigint, code text, name text, price numeric, in_store boolean, image text) language sql stable security definer set search_path = public as
$$ select id, code, name, sale_price, in_store, image from items where category = 'finished' and store_staff() order by id desc $$;
create or replace function add_store_product(p_name text, p_price numeric, p_image text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not store_staff() or p_price <= 0 or trim(p_name) = '' or p_image not like 'p/%' then raise exception 'غير مسموح'; end if;
  insert into items (code, name, sale_price, in_store, image) values ('WEB-' || substr(gen_random_uuid()::text, 1, 6), trim(p_name), p_price, true, p_image);
end $$;
create or replace function set_image(p_item bigint, p_image text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not store_staff() or p_image not like 'p/%' then raise exception 'غير مسموح'; end if;
  update items set image = p_image where id = p_item;
end $$;
revoke execute on function shipments_list(), ship_update(bigint,text,text,text,text), notices(), store_admin(), add_store_product(text,numeric,text), set_image(bigint,text), store_products() from public, anon;
grant execute on function shipments_list(), ship_update(bigint,text,text,text,text), notices(), store_admin(), add_store_product(text,numeric,text), set_image(bigint,text) to authenticated;
grant execute on function store_products() to anon, authenticated;
insert into shipments (order_id) select id from orders where kind = 'sale' and status = 'done' on conflict do nothing;
