create or replace function store_submit(p_kind text, p_name text, p_phone text, p_message text, p_lines jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid; l jsonb := '[]'; s numeric := 0;
begin
  if p_kind not in ('order','support') or length(trim(p_name)) not between 2 and 80 or p_phone !~ '^[0-9+ ]{8,16}$'
    or length(coalesce(p_message,'')) > 1000 or jsonb_array_length(p_lines) > 30 then raise exception 'راجع الاسم ورقم الموبايل'; end if;
  if (select count(*) from store_requests where phone = p_phone and created_at > now() - interval '1 hour') >= 5
    or (select count(*) from store_requests where created_at > now() - interval '1 hour') >= 100 then raise exception 'حاول مرة تانية بعد شوية'; end if;
  if p_kind = 'order' then
    if exists(select 1 from jsonb_array_elements(p_lines) x where (x->>'qty')::numeric > 100000) then raise exception 'أقصى كمية للمنتج 100000'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('item_id', i.id, 'name', i.name, 'qty', (x->>'qty')::numeric, 'price', i.sale_price)), '[]'), coalesce(sum(i.sale_price * (x->>'qty')::numeric), 0)
    into l, s from jsonb_array_elements(p_lines) x join items i on i.id = (x->>'item_id')::bigint
    where i.in_store and i.category = 'finished' and (x->>'qty')::numeric > 0;
    if s = 0 then raise exception 'المنتج لم يعد متاحاً في المتجر، حدّث الصفحة'; end if;
  end if;
  insert into store_requests (kind, name, phone, message, lines, total) values (p_kind, trim(p_name), p_phone, coalesce(p_message,''), l, s) returning token into t;
  return t;
end $$;

create or replace function convert_request(p_id bigint) returns bigint language plpgsql security definer set search_path = public as $$
declare r store_requests; oid bigint;
begin
  if not can_access('sales') then raise exception 'غير مسموح'; end if;
  select * into r from store_requests where id = p_id for update;
  if r.id is null or r.kind <> 'order' or r.status <> 'new' then raise exception 'الطلب اتنفذ قبل كده'; end if;
  insert into orders (kind, partner, note) values ('sale', r.name, 'من المتجر · ' || r.phone || ' · ' || r.message) returning id into oid;
  insert into order_lines (order_id, item_id, qty, price)
  select oid, i.id, (x->>'qty')::numeric, (x->>'price')::numeric from jsonb_array_elements(r.lines) x
  cross join lateral (select id from items where id = (x->>'item_id')::bigint or (x->>'item_id' is null and name = x->>'name') limit 1) i;
  if not found then raise exception 'المنتجات غير موجودة'; end if;
  update store_requests set status = 'done', reply = coalesce(reply, 'استلمنا طلبك وجاري تجهيزه') where id = p_id;
  return oid;
end $$;
revoke execute on function convert_request(bigint) from public, anon;
grant execute on function convert_request(bigint) to authenticated;

create or replace function notices() returns table (dept text, label text, total int) language sql stable security definer set search_path = public as $$
with stock as (select i.id, i.category, i.reorder_level,
  coalesce((select sum(m.qty) from stock_moves m where m.item_id = i.id), 0) as on_hand,
  coalesce((select sum(l.qty) from order_lines l join orders o on o.id = l.order_id where l.item_id = i.id and o.kind = 'sale' and o.status = 'confirmed'), 0) as reserved
  from items i)
select * from (
  select 'stock_out', 'أوامر بيع منتظرة الصرف', count(*)::int from orders where kind = 'sale' and status = 'confirmed' and can_access('stock_sales')
  union all select 'stock_in', 'أوامر شراء منتظرة الاستلام', count(*)::int from orders where kind = 'purchase' and status = 'confirmed' and can_access('stock_purchases')
  union all select 'stock', 'أوامر منتظرة', count(*)::int from orders where status = 'confirmed' and can_access('stock')
  union all select 'products', 'منتجات مطلوبة ورصيدها لا يكفي', count(*)::int from stock where category = 'finished' and reserved > on_hand and can_access('products')
  union all select 'mfg_finished', 'منتجات مطلوب تصنيعها', count(*)::int from stock where category = 'finished' and reserved > on_hand and can_access('mfg_finished')
  union all select 'purchases', 'خامات وصلت حد إعادة الطلب', count(*)::int from stock where category = 'raw' and reorder_level > 0 and on_hand <= reorder_level and can_access('purchases')
  union all select 'shipping', 'شحنات جاهزة', count(*)::int from shipments where status = 'ready' and ship_staff()
  union all select 'drivers', 'شحنات في الطريق', count(*)::int from shipments where status = 'onway' and ship_staff()
  union all select 'sales', 'طلبات جديدة من المتجر', count(*)::int from store_requests where kind = 'order' and status = 'new' and can_access('sales')
  union all select 'sales', 'تم توصيلها آخر 24 ساعة', count(*)::int from shipments where delivered_at > now() - interval '1 day' and can_access('sales')
  union all select 'customers', 'طلبات واستفسارات العملاء', count(*)::int from store_requests where status = 'new' and store_staff()
) x(dept, label, total) where total > 0 $$;
