-- آمن تشغيله أكثر من مرة
alter table departments add column if not exists parent text references departments;
update departments set parent = 'stock' where id in ('stock_out','stock_in','stock_check','item_codes');
create or replace function can_access(d text) returns boolean language sql stable security definer set search_path = public as
$$ select is_admin() or exists(select 1 from memberships m where m.user_id = auth.uid() and (m.dept_id = d or m.dept_id = (select parent from departments where id = d))) $$;

alter table profiles add column if not exists dept_id text references departments;
create or replace function assign_department(uid uuid, d text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() or not exists(select 1 from profiles where id = uid and code is not null) then raise exception 'غير مسموح'; end if;
  update profiles set dept_id = d where id = uid;
  delete from memberships where user_id = uid;
  insert into memberships values (uid, d);
end $$;
revoke execute on function join_dept(text, text), set_dept_password(text, text) from public, anon, authenticated;

alter table messages add column if not exists image text;
drop policy if exists ms2 on messages;
create policy ms2 on messages for insert with check (can_access(dept_id) and user_id = auth.uid() and sender = auth.jwt()->>'email'
  and (voice is null or voice like dept_id || '/%') and (image is null or image like dept_id || '/%'));

create table if not exists employee_docs (id bigint generated always as identity primary key, user_id uuid not null references profiles on delete cascade, title text not null, path text not null check (path like user_id::text || '/%'), created_at timestamptz not null default now());
alter table employee_docs enable row level security;
grant select, insert, delete on employee_docs to authenticated;
drop policy if exists e1 on employee_docs; create policy e1 on employee_docs for select using (can_access('hr'));
drop policy if exists e2 on employee_docs; create policy e2 on employee_docs for insert with check (can_access('hr'));
drop policy if exists e3 on employee_docs; create policy e3 on employee_docs for delete using (can_access('hr'));
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('hrfiles','hrfiles',false,10485760, array['image/jpeg','image/png','image/webp','application/pdf']) on conflict (id) do nothing;
drop policy if exists hf1 on storage.objects; create policy hf1 on storage.objects for select to authenticated using (bucket_id = 'hrfiles' and can_access('hr'));
drop policy if exists hf2 on storage.objects; create policy hf2 on storage.objects for insert to authenticated with check (bucket_id = 'hrfiles' and can_access('hr'));
drop policy if exists hf3 on storage.objects; create policy hf3 on storage.objects for delete to authenticated using (bucket_id = 'hrfiles' and can_access('hr'));

create table if not exists sheets (id bigint generated always as identity primary key, dept_id text not null references departments, name text not null check (length(name) <= 60), cells jsonb not null default '{}', n_rows int not null default 30, n_cols int not null default 8, created_at timestamptz not null default now());
alter table sheets enable row level security;
grant select, insert, update, delete on sheets to authenticated;
drop policy if exists sh1 on sheets; create policy sh1 on sheets for select using (can_access(dept_id));
drop policy if exists sh2 on sheets; create policy sh2 on sheets for insert with check (can_access(dept_id));
drop policy if exists sh3 on sheets; create policy sh3 on sheets for update using (can_access(dept_id)) with check (can_access(dept_id));
drop policy if exists sh4 on sheets; create policy sh4 on sheets for delete using (is_admin());
create or replace function set_cell(sid bigint, cell text, val text) returns void language sql as
$$ update sheets set cells = case when val = '' then cells - cell else cells || jsonb_build_object(cell, val) end where id = sid $$;

insert into departments (id, name, icon, color, sort) values ('accounting','الحسابات','📒','#1b7f5a',3) on conflict (id) do nothing;
create table if not exists accounts (id uuid primary key default gen_random_uuid(), code text not null unique, name text not null, type text not null check (type in ('asset','liability','equity','revenue','expense')), opening_balance numeric not null default 0);
create table if not exists journal_entries (id uuid primary key default gen_random_uuid(), entry_date date not null, description text not null, reference text, status text not null default 'posted', created_by uuid default auth.uid());
create table if not exists journal_lines (id bigint generated always as identity primary key, entry_id uuid not null references journal_entries on delete cascade, account_id uuid not null references accounts, debit numeric not null default 0, credit numeric not null default 0);
alter table accounts enable row level security;
alter table journal_entries enable row level security;
alter table journal_lines enable row level security;
grant select, insert on accounts to authenticated;
grant select on journal_entries, journal_lines to authenticated;
drop policy if exists ac1 on accounts; create policy ac1 on accounts for select using (can_access('accounting'));
drop policy if exists ac2 on accounts; create policy ac2 on accounts for insert with check (can_access('accounting'));
drop policy if exists je1 on journal_entries; create policy je1 on journal_entries for select using (can_access('accounting'));
drop policy if exists jl1 on journal_lines; create policy jl1 on journal_lines for select using (can_access('accounting'));
create or replace function post_entry(p_date date, p_memo text, p_ref text, p_dr uuid, p_cr uuid, p_amount numeric) returns void
language plpgsql security definer set search_path = public as $$
declare e uuid;
begin
  if not can_access('accounting') then raise exception 'غير مسموح'; end if;
  if p_amount <= 0 or p_dr = p_cr then raise exception 'قيد غير صحيح'; end if;
  insert into journal_entries (entry_date, description, reference) values (p_date, p_memo, nullif(p_ref,'')) returning id into e;
  insert into journal_lines (entry_id, account_id, debit, credit) values (e, p_dr, p_amount, 0), (e, p_cr, 0, p_amount);
end $$;
create or replace function account_totals() returns table (account_id uuid, debit numeric, credit numeric) language sql as
$$ select account_id, sum(debit), sum(credit) from journal_lines group by account_id $$;
