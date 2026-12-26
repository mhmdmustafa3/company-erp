alter table items add column if not exists video text, add column if not exists archived boolean not null default false;
grant update (code, name, unit, reorder_level) on items to authenticated;
create or replace function delete_item(p_item bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if not (can_access('stock') or can_access('purchases')) then raise exception 'غير مسموح'; end if;
  if exists(select 1 from order_lines l join orders o on o.id = l.order_id where l.item_id = p_item and o.status = 'confirmed') then raise exception 'الصنف عليه أوامر مفتوحة'; end if;
  update items set archived = true, in_store = false, code = code || '~' || id where id = p_item and not archived;
end $$;
create or replace function inventory() returns table (id bigint, code text, name text, unit text, reorder_level numeric, on_hand numeric, reserved numeric, incoming numeric, category text)
language sql stable security definer set search_path = public as $$
select i.id, i.code, i.name, i.unit, i.reorder_level,
  coalesce((select sum(m.qty) from stock_moves m where m.item_id = i.id), 0),
  coalesce((select sum(l.qty) from order_lines l join orders o on o.id = l.order_id where l.item_id = i.id and o.kind = 'sale' and o.status = 'confirmed'), 0),
  coalesce((select sum(l.qty) from order_lines l join orders o on o.id = l.order_id where l.item_id = i.id and o.kind = 'purchase' and o.status = 'confirmed'), 0),
  i.category
from items i where trade_access() and not i.archived order by i.code $$;

-- سطور الأذونات المكتوبة تلقائياً من الأوامر لا تُحسب مرتين
create or replace function write_permit() returns trigger language plpgsql security definer set search_path = public as $$
declare target text := case new.kind when 'sale' then 'stock_out' else 'stock_in' end;
begin
  insert into records (dept_id, data)
  select target, (select coalesce(jsonb_object_agg(f.id, case f.label
      when 'رقم الإذن' then new.id::text when 'التاريخ' then (now() at time zone 'Africa/Cairo')::date::text
      when 'كود الصنف' then i.code when 'اسم الصنف' then i.name when 'العدد' then l.qty::text else new.partner end), '{}')
    from fields f where f.dept_id = target and f.label in ('رقم الإذن','التاريخ','كود الصنف','اسم الصنف','العدد','المورد','المستلم')) || '{"_skip":1}'
  from order_lines l join items i on i.id = l.item_id where l.order_id = new.id;
  return new;
end $$;

alter table stock_moves add column if not exists record_id uuid;
drop trigger if exists permit_stock on records;
-- السطور القديمة لا تغيّر الرصيد
update records set data = data || '{"_skip":1}' where dept_id in ('stock_in','stock_out') and not exists(select 1 from stock_moves m where m.record_id = records.id);

create or replace function permit_move() returns trigger language plpgsql security definer set search_path = public as $$
declare r records; old_item bigint; it bigint; c text; q text; amount numeric;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if r.dept_id not in ('stock_in','stock_out') or r.data ? '_skip' then return null; end if;
  delete from stock_moves where record_id = r.id returning item_id into old_item;
  if tg_op <> 'DELETE' then
    select trim(translate(r.data->>(f.id::text), '٠١٢٣٤٥٦٧٨٩', '0123456789')) into c from fields f where f.dept_id = r.dept_id and f.label = 'كود الصنف' limit 1;
    select trim(translate(r.data->>(f.id::text), '٠١٢٣٤٥٦٧٨٩', '0123456789')) into q from fields f where f.dept_id = r.dept_id and f.label = 'العدد' limit 1;
    if c <> '' and q ~ '^[0-9]+(\.[0-9]+)?$' then
      select id into it from items where code = c and not archived for update;
      if it is null then raise exception 'كود الصنف % غير موجود', c; end if;
      amount := case r.dept_id when 'stock_in' then q::numeric else -q::numeric end;
      insert into stock_moves (item_id, qty, note, record_id) values (it, amount, 'إذن يدوي', r.id);
    end if;
  end if;
  if exists(select 1 from stock_moves where item_id in (it, old_item) group by item_id having sum(qty) < 0) then raise exception 'الرصيد لا يكفي'; end if;
  return null;
end $$;
create trigger permit_stock after insert or update or delete on records for each row execute function permit_move();

insert into storage.buckets (id, name, public) values ('products','products',true) on conflict (id) do nothing;
update storage.buckets set file_size_limit = 20971520, allowed_mime_types = array['image/jpeg','video/mp4','video/webm','video/quicktime'] where id = 'products';
create or replace function set_video(p_item bigint, p_video text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not store_staff() or p_video not like 'v/%' then raise exception 'غير مسموح'; end if;
  update items set video = p_video where id = p_item;
end $$;
drop function if exists store_products(); drop function if exists store_admin();
create function store_products() returns table (id bigint, name text, unit text, price numeric, image text, video text) language sql stable security definer set search_path = public as
$$ select id, name, unit, sale_price, image, video from items where in_store and not archived and sale_price > 0 and category = 'finished' order by id desc $$;
create function store_admin() returns table (id bigint, code text, name text, price numeric, in_store boolean, image text, video text) language sql stable security definer set search_path = public as
$$ select id, code, name, sale_price, in_store, image, video from items where category = 'finished' and not archived and store_staff() order by id desc $$;
revoke execute on function delete_item(bigint), set_video(bigint,text), store_admin(), store_products() from public, anon;
grant execute on function delete_item(bigint), set_video(bigint,text), store_admin() to authenticated;
grant execute on function store_products() to anon, authenticated;
