alter table orders add column if not exists hidden boolean not null default false;
create or replace function clear_log(p_kind text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'للإدارة فقط'; end if;
  case p_kind
    when 'shipments' then delete from shipments where status = 'delivered';
    when 'issues' then delete from material_issues where status <> 'new';
    when 'inspections' then delete from inspections where status = 'returned';
    when 'productions' then delete from productions where stage = 'received';
    when 'requests' then
      update material_issues set request_id = null where request_id in (select id from prod_requests where status = 'done');
      delete from prod_requests where status = 'done';
    when 'expenses' then delete from expenses where true;
    when 'sales' then update orders set hidden = true where kind = 'sale' and status <> 'confirmed';
    when 'purchases' then update orders set hidden = true where kind = 'purchase' and status <> 'confirmed';
    else raise exception 'سجل غير معروف';
  end case;
end $$;
revoke execute on function clear_log(text) from public, anon;
grant execute on function clear_log(text) to authenticated;

-- حساب الأدمن
do $$
declare uid uuid; mail text := 'taqnor2010@gmail.com';
begin
  select id into uid from auth.users where email = mail;
  if uid is null then
    uid := gen_random_uuid();
    insert into auth.users (instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change,email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000',uid,'authenticated','authenticated',mail,extensions.crypt('taqnor',extensions.gen_salt('bf')),now(),'{"provider":"email","providers":["email"]}','{}',now(),now(),'','','','');
    insert into auth.identities (provider_id,user_id,identity_data,provider,created_at,updated_at)
    values (uid::text,uid,jsonb_build_object('sub',uid::text,'email',mail),'email',now(),now());
  else
    update auth.users set encrypted_password = extensions.crypt('taqnor',extensions.gen_salt('bf')), email_confirmed_at = coalesce(email_confirmed_at, now()) where id = uid;
  end if;
  insert into profiles (id, email) values (uid, mail) on conflict (id) do nothing;
  update profiles set is_admin = true where id = uid;
end $$;
notify pgrst, 'reload schema';
