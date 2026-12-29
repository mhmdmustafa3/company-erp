create table if not exists calls (id bigint generated always as identity primary key, from_id uuid not null default auth.uid() references profiles on delete cascade, to_id uuid not null references profiles on delete cascade, video boolean not null default false, offer jsonb not null, answer jsonb, status text not null default 'ringing' check (status in ('ringing','active','ended','declined','missed')), created_at timestamptz not null default now());
alter table calls enable row level security;
grant select, insert on calls to authenticated;
grant update (answer, status) on calls to authenticated;
drop policy if exists cl1 on calls; create policy cl1 on calls for select using (auth.uid() in (from_id, to_id));
drop policy if exists cl2 on calls; create policy cl2 on calls for insert with check (from_id = auth.uid());
drop policy if exists cl3 on calls; create policy cl3 on calls for update using (auth.uid() in (from_id, to_id));
create or replace function incoming_call() returns table (id bigint, video boolean, offer jsonb, caller text) language sql stable security definer set search_path = public as $$
select c.id, c.video, c.offer, coalesce(p.name, p.code, 'الإدارة') from calls c join profiles p on p.id = c.from_id
where c.to_id = auth.uid() and c.status = 'ringing' and c.created_at > now() - interval '40 seconds' order by c.id desc limit 1 $$;

alter table payroll add column if not exists net numeric;
create table if not exists expenses (id bigint generated always as identity primary key, day date not null, kind text not null check (kind in ('fuel','maintenance','rent','utilities','other')), amount numeric not null check (amount > 0), vehicle text, liters numeric check (liters >= 0), note text, created_by uuid default auth.uid());
alter table expenses enable row level security;
grant select, insert, update, delete on expenses to authenticated;
drop policy if exists ex1 on expenses; create policy ex1 on expenses for all using (can_access('accounting')) with check (can_access('accounting'));
create or replace function finance_summary(p_month date) returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not can_access('accounting') then raise exception 'غير مسموح'; end if;
  return json_build_object(
    'sales', (select coalesce(sum(l.qty * l.price), 0) from order_lines l join orders o on o.id = l.order_id where o.kind = 'sale' and o.status = 'done' and date_trunc('month', o.done_at at time zone 'Africa/Cairo') = p_month),
    'purchases', (select coalesce(sum(l.qty * l.price), 0) from order_lines l join orders o on o.id = l.order_id where o.kind = 'purchase' and o.status = 'done' and date_trunc('month', o.done_at at time zone 'Africa/Cairo') = p_month),
    'salaries', (select coalesce(sum(coalesce(y.net, i.salary, 0)), 0) from profiles p left join hr_info i on i.user_id = p.id left join payroll y on y.user_id = p.id and y.month = p_month where p.code is not null and p.active),
    'saved', (select count(*) from payroll where month = p_month and net is not null),
    'employees', (select count(*) from profiles where code is not null and active));
end $$;
revoke execute on function incoming_call(), finance_summary(date) from public, anon;
grant execute on function incoming_call(), finance_summary(date) to authenticated;
notify pgrst, 'reload schema';
