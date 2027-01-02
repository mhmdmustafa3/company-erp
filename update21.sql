create table if not exists app_settings (key text primary key, value text);
alter table app_settings enable row level security;
create or replace function get_wall() returns text language sql stable security definer set search_path = public as $$ select value from app_settings where key = 'wall' $$;
create or replace function set_wall(p_value text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() or length(p_value) > 400 then raise exception 'للإدارة فقط'; end if;
  insert into app_settings values ('wall', p_value) on conflict (key) do update set value = excluded.value;
end $$;
revoke execute on function set_wall(text) from public, anon;
grant execute on function set_wall(text) to authenticated;
grant execute on function get_wall() to anon, authenticated;
notify pgrst, 'reload schema';
