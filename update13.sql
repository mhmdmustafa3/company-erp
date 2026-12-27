alter table material_issues add column if not exists request_id bigint references prod_requests;
alter table material_issues drop constraint if exists material_issues_status_check;
alter table material_issues add constraint material_issues_status_check check (status in ('new','done','cancelled'));

create or replace function confirm_issue(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare r material_issues; pid bigint;
begin
  select * into r from material_issues where id = p_id for update;
  if r.id is null or r.status <> 'new' then raise exception 'الإذن اتنفذ قبل كده'; end if;
  if not can_access(wh_of(case r.dept_id when 'mfg_finished' then 'fin_mat' else 'raw' end)) then raise exception 'غير مسموح'; end if;
  perform 1 from items where id = r.item_id or id in (select (x->>'item_id')::bigint from jsonb_array_elements(r.inputs) x) order by id for update;
  if exists(select 1 from (select (x->>'item_id')::bigint as item, sum((x->>'qty')::numeric) as need from jsonb_array_elements(r.inputs) x group by 1) n
    where n.need > coalesce((select sum(m.qty) from stock_moves m where m.item_id = n.item), 0)) then raise exception 'رصيد الخامات لا يكفي'; end if;
  insert into productions (dept_id, item_id, qty, inputs) values (r.dept_id, r.item_id, r.qty, r.inputs) returning id into pid;
  insert into stock_moves (item_id, qty, note) select (x->>'item_id')::bigint, -(x->>'qty')::numeric, 'تصنيع #' || pid from jsonb_array_elements(r.inputs) x;
  insert into stock_moves (item_id, qty, note) values (r.item_id, r.qty, 'تصنيع #' || pid);
  update material_issues set status = 'done' where id = p_id;
end $$;

create or replace function cancel_issue(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare r material_issues;
begin
  select * into r from material_issues where id = p_id for update;
  if r.id is null or r.status <> 'new' then raise exception 'لا يمكن الإلغاء'; end if;
  if not (can_access(r.dept_id) or can_access(wh_of(case r.dept_id when 'mfg_finished' then 'fin_mat' else 'raw' end))) then raise exception 'غير مسموح'; end if;
  update material_issues set status = 'cancelled' where id = p_id;
  update prod_requests set status = 'new' where id = r.request_id;
end $$;

create or replace function run_request(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare r prod_requests; cat text;
begin
  select * into r from prod_requests where id = p_id for update;
  if r.id is null or r.status <> 'new' then raise exception 'الطلب اتنفذ قبل كده'; end if;
  select category into cat from items where id = r.item_id;
  perform produce(case cat when 'finished' then 'mfg_finished' else 'mfg_raw' end, r.item_id, r.qty,
    (select coalesce(jsonb_agg(jsonb_build_object('item_id', b.material_id, 'qty', b.qty * r.qty, 'name', i.name)), '[]') from boms b join items i on i.id = b.material_id where b.product_id = r.item_id));
  update material_issues set request_id = p_id where id = currval(pg_get_serial_sequence('material_issues','id'));
  update prod_requests set status = 'done' where id = p_id;
end $$;

alter table shipments add column if not exists vehicle text, add column if not exists photo text, add column if not exists shipped_at timestamptz;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('ships','ships',false,3145728,array['image/jpeg']) on conflict (id) do nothing;
drop policy if exists sp1 on storage.objects; create policy sp1 on storage.objects for select to authenticated using (bucket_id = 'ships' and (ship_staff() or can_access('sales')));
drop policy if exists sp2 on storage.objects; create policy sp2 on storage.objects for insert to authenticated with check (bucket_id = 'ships' and ship_staff());

drop function if exists shipments_list();
drop function if exists ship_update(bigint,text,text,text,text);
create function shipments_list() returns table (id bigint, order_id bigint, partner text, items text, driver text, vehicle text, photo text, status text, receiver text, location text, shipped_at timestamptz, delivered_at timestamptz) language sql stable security definer set search_path = public as $$
select s.id, s.order_id, o.partner, (select string_agg(i.name || ' × ' || l.qty, '، ') from order_lines l join items i on i.id = l.item_id where l.order_id = o.id), s.driver, s.vehicle, s.photo, s.status, s.receiver, s.location, s.shipped_at, s.delivered_at
from shipments s join orders o on o.id = s.order_id where ship_staff() or can_access('sales') order by s.id desc limit 200 $$;
create or replace function ship_update(p_id bigint, p_status text, p_driver text, p_vehicle text, p_photo text, p_receiver text, p_location text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not ship_staff() then raise exception 'غير مسموح'; end if;
  if p_status = 'onway' and trim(coalesce(p_driver,'')) <> '' and trim(coalesce(p_vehicle,'')) <> '' and p_photo like 's/%' then
    update shipments set status = 'onway', driver = p_driver, vehicle = p_vehicle, photo = p_photo, shipped_at = now() where id = p_id and status = 'ready';
  elsif p_status = 'delivered' and trim(coalesce(p_receiver,'')) <> '' then
    update shipments set status = 'delivered', receiver = p_receiver, location = p_location, delivered_at = now() where id = p_id and status = 'onway';
  else raise exception 'البيانات ناقصة'; end if;
  if not found then raise exception 'حالة الشحنة اتغيرت'; end if;
end $$;
revoke execute on function cancel_issue(bigint), shipments_list(), ship_update(bigint,text,text,text,text,text,text) from public, anon;
grant execute on function cancel_issue(bigint), shipments_list(), ship_update(bigint,text,text,text,text,text,text) to authenticated;
notify pgrst, 'reload schema';
