insert into departments (id, name, icon, color, sort, parent) values
('stock_raw','مخزن المواد الخام','🧱','#7c5c2e',13,'stock'), ('stock_finished','مخزن المنتج التام','📦','#7c5c2e',13,'stock')
on conflict (id) do nothing;

alter table items add column if not exists category text not null default 'finished' check (category in ('raw','finished'));
grant update (category) on items to authenticated;
drop policy if exists it3 on items; create policy it3 on items for update using (can_access('stock') or can_access('purchases'));

drop function if exists inventory();
create function inventory() returns table (id bigint, code text, name text, unit text, reorder_level numeric, on_hand numeric, reserved numeric, incoming numeric, category text)
language sql stable security definer set search_path = public as $$
select i.id, i.code, i.name, i.unit, i.reorder_level,
  coalesce((select sum(m.qty) from stock_moves m where m.item_id = i.id), 0),
  coalesce((select sum(l.qty) from order_lines l join orders o on o.id = l.order_id where l.item_id = i.id and o.kind = 'sale' and o.status = 'confirmed'), 0),
  coalesce((select sum(l.qty) from order_lines l join orders o on o.id = l.order_id where l.item_id = i.id and o.kind = 'purchase' and o.status = 'confirmed'), 0),
  i.category
from items i where trade_access() order by i.code $$;
revoke execute on function inventory() from public, anon;
grant execute on function inventory() to authenticated;

-- عند الصرف أو الاستلام تُكتب السطور تلقائياً في جدول الإذن
create or replace function write_permit() returns trigger language plpgsql security definer set search_path = public as $$
declare target text := case new.kind when 'sale' then 'stock_out' else 'stock_in' end;
begin
  insert into records (dept_id, data)
  select target, (select coalesce(jsonb_object_agg(f.id, case f.label
      when 'رقم الإذن' then new.id::text
      when 'التاريخ' then (now() at time zone 'Africa/Cairo')::date::text
      when 'كود الصنف' then i.code
      when 'اسم الصنف' then i.name
      when 'العدد' then l.qty::text
      when 'المورد' then new.partner
      when 'المستلم' then new.partner end), '{}')
    from fields f where f.dept_id = target and f.label in ('رقم الإذن','التاريخ','كود الصنف','اسم الصنف','العدد','المورد','المستلم'))
  from order_lines l join items i on i.id = l.item_id where l.order_id = new.id;
  return new;
end $$;
drop trigger if exists order_done on orders;
create trigger order_done after update of status on orders for each row
when (old.status = 'confirmed' and new.status = 'done') execute function write_permit();
