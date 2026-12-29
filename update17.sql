create table if not exists inspections (id bigint generated always as identity primary key, item_id bigint not null references items, name text not null, qty numeric not null check (qty > 0), passed numeric, note text check (length(note) <= 300), status text not null default 'sent' check (status in ('sent','checked','returned')), created_at timestamptz not null default now());
alter table inspections enable row level security;
grant select on inspections to authenticated;
drop policy if exists qc1 on inspections; create policy qc1 on inspections for select using (can_access('quality') or can_access('stock_finished'));
create or replace function qc_send(p_item bigint, p_qty numeric) returns void language plpgsql security definer set search_path = public as $$
declare i items; n bigint;
begin
  if not can_access('stock_finished') then raise exception 'غير مسموح'; end if;
  select * into i from items where id = p_item and category = 'finished' and not archived for update;
  if i.id is null or p_qty <= 0 or p_qty > coalesce((select sum(qty) from stock_moves where item_id = p_item), 0) then raise exception 'الرصيد لا يكفي'; end if;
  insert into inspections (item_id, name, qty) values (p_item, i.name, p_qty) returning id into n;
  insert into stock_moves (item_id, qty, note) values (p_item, -p_qty, 'إرسال للفحص #' || n);
end $$;
create or replace function qc_check(p_id bigint, p_passed numeric, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not can_access('quality') then raise exception 'غير مسموح'; end if;
  update inspections set passed = p_passed, note = p_note, status = 'checked' where id = p_id and status = 'sent' and p_passed between 0 and qty;
  if not found then raise exception 'راجع العدد المقبول'; end if;
end $$;
create or replace function qc_return(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare x inspections;
begin
  if not can_access('stock_finished') then raise exception 'غير مسموح'; end if;
  select * into x from inspections where id = p_id for update;
  if x.id is null or x.status <> 'checked' then raise exception 'اتستلم قبل كده'; end if;
  if x.passed > 0 then insert into stock_moves (item_id, qty, note) values (x.item_id, x.passed, 'رجوع من الفحص #' || x.id); end if;
  update inspections set status = 'returned' where id = p_id;
end $$;

-- حذف الرسائل والمحادثات
alter table dms add column if not exists hidden_for uuid[] not null default '{}';
grant delete on dms to authenticated;
drop policy if exists dm1 on dms; create policy dm1 on dms for select using (auth.uid() in (user_id, to_id) and not auth.uid() = any(hidden_for));
drop policy if exists dm3 on dms; create policy dm3 on dms for delete using (user_id = auth.uid());
drop policy if exists ms3 on messages; create policy ms3 on messages for delete using (is_admin() or user_id = auth.uid());
create or replace function dm_clear(p_other uuid) returns void language sql security definer set search_path = public as $$
update dms set hidden_for = array_append(hidden_for, auth.uid()), read_at = case when to_id = auth.uid() then coalesce(read_at, now()) else read_at end
where ((user_id = auth.uid() and to_id = p_other) or (to_id = auth.uid() and user_id = p_other)) and not auth.uid() = any(hidden_for) $$;
create or replace function dm_list() returns table (id uuid, code text, name text, last_body text, last_at timestamptz, unread int) language sql stable security definer set search_path = public as $$
select p.id, coalesce(p.code,'ADMIN'), coalesce(p.name,'الإدارة'),
  coalesce(nullif(m.body,''), case when m.voice is not null then '🎤 رسالة صوتية' when m.image is not null then '📷 صورة' end), m.created_at,
  (select count(*)::int from dms u where u.to_id = auth.uid() and u.user_id = p.id and u.read_at is null and not auth.uid() = any(u.hidden_for))
from profiles p
left join lateral (select * from dms x where ((x.user_id = auth.uid() and x.to_id = p.id) or (x.to_id = auth.uid() and x.user_id = p.id)) and not auth.uid() = any(x.hidden_for) order by x.id desc limit 1) m on true
where auth.uid() is not null and p.id <> auth.uid() and p.active and (p.code is not null or p.is_admin)
order by m.created_at desc nulls last, 2 $$;
revoke execute on function qc_send(bigint,numeric), qc_check(bigint,numeric,text), qc_return(bigint), dm_clear(uuid) from public, anon;
grant execute on function qc_send(bigint,numeric), qc_check(bigint,numeric,text), qc_return(bigint), dm_clear(uuid) to authenticated;

do $$ begin if to_regprocedure('notices_v2()') is null then alter function notices() rename to notices_v2; end if; end $$;
create or replace function notices() returns table (dept text, label text, total int) language sql stable security definer set search_path = public as $$
select * from notices_v2()
union all select * from (
  select 'quality', 'منتجات منتظرة الفحص', count(*)::int from inspections where status = 'sent' and can_access('quality')
  union all select 'stock_finished', 'نتائج فحص منتظرة الاستلام', count(*)::int from inspections where status = 'checked' and can_access('stock_finished')
) x(dept, label, total) where total > 0 $$;
notify pgrst, 'reload schema';
