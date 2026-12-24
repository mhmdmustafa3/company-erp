create table if not exists dms (id bigint generated always as identity primary key, user_id uuid not null default auth.uid() references profiles on delete cascade, to_id uuid not null references profiles on delete cascade, body text check (length(body) <= 2000), voice text, image text, created_at timestamptz not null default now());
alter table dms enable row level security;
grant select, insert on dms to authenticated;
drop policy if exists dm1 on dms; create policy dm1 on dms for select using (auth.uid() in (user_id, to_id));
drop policy if exists dm2 on dms; create policy dm2 on dms for insert with check (user_id = auth.uid()
  and (voice is null or voice like least(user_id::text, to_id::text) || '_' || greatest(user_id::text, to_id::text) || '/%')
  and (image is null or image like least(user_id::text, to_id::text) || '_' || greatest(user_id::text, to_id::text) || '/%'));
insert into storage.buckets (id, name, public, file_size_limit) values ('dm','dm',false,5242880) on conflict (id) do nothing;
drop policy if exists dmf1 on storage.objects; create policy dmf1 on storage.objects for select to authenticated using (bucket_id = 'dm' and auth.uid()::text = any(string_to_array((storage.foldername(name))[1], '_')));
drop policy if exists dmf2 on storage.objects; create policy dmf2 on storage.objects for insert to authenticated with check (bucket_id = 'dm' and auth.uid()::text = any(string_to_array((storage.foldername(name))[1], '_')));
create or replace function directory() returns table (id uuid, code text, name text) language sql stable security definer set search_path = public as
$$ select p.id, coalesce(p.code,'ADMIN'), coalesce(p.name,'الإدارة') from profiles p where auth.uid() is not null and p.id <> auth.uid() and p.active and (p.code is not null or p.is_admin) order by 2 $$;
revoke execute on function directory() from public, anon;
grant execute on function directory() to authenticated;
