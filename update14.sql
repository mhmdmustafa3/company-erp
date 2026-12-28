alter table productions add column if not exists stage text not null default 'received' check (stage in ('made','sent','received'));
drop policy if exists pr1 on productions; create policy pr1 on productions for select using (trade_access());

create or replace function confirm_issue(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare r material_issues; pid bigint;
begin
  select * into r from material_issues where id = p_id for update;
  if r.id is null or r.status <> 'new' then raise exception 'الإذن اتنفذ قبل كده'; end if;
  if not can_access(wh_of(case r.dept_id when 'mfg_finished' then 'fin_mat' else 'raw' end)) then raise exception 'غير مسموح'; end if;
  perform 1 from items where id in (select (x->>'item_id')::bigint from jsonb_array_elements(r.inputs) x) order by id for update;
  if exists(select 1 from (select (x->>'item_id')::bigint as item, sum((x->>'qty')::numeric) as need from jsonb_array_elements(r.inputs) x group by 1) n
    where n.need > coalesce((select sum(m.qty) from stock_moves m where m.item_id = n.item), 0)) then raise exception 'رصيد الخامات لا يكفي'; end if;
  insert into productions (dept_id, item_id, qty, inputs, stage) values (r.dept_id, r.item_id, r.qty, r.inputs, 'made') returning id into pid;
  insert into stock_moves (item_id, qty, note) select (x->>'item_id')::bigint, -(x->>'qty')::numeric, 'تصنيع #' || pid from jsonb_array_elements(r.inputs) x;
  update material_issues set status = 'done' where id = p_id;
end $$;
create or replace function deliver_production(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if not can_access('production') then raise exception 'غير مسموح'; end if;
  update productions set stage = 'sent' where id = p_id and stage = 'made';
  if not found then raise exception 'اتسلم قبل كده'; end if;
end $$;
create or replace function receive_production(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare r productions;
begin
  select * into r from productions where id = p_id for update;
  if r.id is null or r.stage <> 'sent' then raise exception 'اتستلم قبل كده'; end if;
  if not can_access(wh_of((select category from items where id = r.item_id))) then raise exception 'غير مسموح'; end if;
  insert into stock_moves (item_id, qty, note) values (r.item_id, r.qty, 'استلام إنتاج #' || r.id);
  update productions set stage = 'received' where id = p_id;
end $$;

alter table hr_info add column if not exists photo text;
create table if not exists payroll (user_id uuid not null references profiles on delete cascade, month date not null, absent numeric not null default 0, overtime numeric not null default 0, advances numeric not null default 0, penalties numeric not null default 0, bonus numeric not null default 0, primary key (user_id, month), check (least(absent, overtime, advances, penalties, bonus) >= 0));
alter table payroll enable row level security;
grant select, insert, update, delete on payroll to authenticated;
drop policy if exists py1 on payroll; create policy py1 on payroll for all using (can_access('hr')) with check (can_access('hr'));
create or replace function hr_save(p_uid uuid, p_name text, p_job text, p_salary numeric, p_photo text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not can_access('hr') or p_salary < 0 then raise exception 'غير مسموح'; end if;
  update profiles set name = coalesce(nullif(trim(p_name), ''), name) where id = p_uid and code is not null;
  insert into hr_info (user_id, job, salary, photo) values (p_uid, p_job, p_salary, p_photo)
  on conflict (user_id) do update set job = excluded.job, salary = excluded.salary, photo = coalesce(excluded.photo, hr_info.photo);
end $$;
revoke execute on function deliver_production(bigint), receive_production(bigint), hr_save(uuid,text,text,numeric,text) from public, anon;
grant execute on function deliver_production(bigint), receive_production(bigint), hr_save(uuid,text,text,numeric,text) to authenticated;

do $$ begin
  if to_regprocedure('notices_base()') is null then alter function notices() rename to notices_base; end if;
end $$;
create or replace function notices() returns table (dept text, label text, total int) language sql stable security definer set search_path = public as $$
select * from notices_base() b where b.dept <> 'drivers'
union all select * from (
  select 'hr', 'طلبات إجازة منتظرة', count(*)::int from leaves where status = 'pending' and can_access('hr')
  union all select 'production', 'إنتاج جاهز للتسليم للمخزن', count(*)::int from productions where stage = 'made' and can_access('production')
  union all select wh_of(i.category), 'إنتاج منتظر الاستلام', count(*)::int from productions p join items i on i.id = p.item_id where p.stage = 'sent' and can_access(wh_of(i.category)) group by 1
) x(dept, label, total) where total > 0 $$;
notify pgrst, 'reload schema';
