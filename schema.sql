-- شغّل الملف كله مرة واحدة في Supabase > SQL Editor
create extension if not exists pgcrypto with schema extensions;

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  email text, is_admin boolean not null default false);
create table departments (id text primary key, name text, icon text, color text, sort int);
create table dept_secrets (dept_id text primary key references departments, hash text not null);
create table memberships (
  user_id uuid references profiles on delete cascade,
  dept_id text references departments, primary key (user_id, dept_id));
create table fields (
  id uuid primary key default gen_random_uuid(),
  dept_id text not null references departments,
  label text not null, type text not null default 'text'
  check (type in ('text','number','date','time','url')),
  created_at timestamptz default now());
create table records (
  id uuid primary key default gen_random_uuid(),
  dept_id text not null references departments,
  data jsonb not null, created_by uuid default auth.uid(),
  created_at timestamptz not null default now());
create table attempts (user_id uuid, at timestamptz default now());

create function new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin insert into profiles (id, email) values (new.id, new.email); return new; end $$;
create trigger on_signup after insert on auth.users for each row execute function new_user();

create function is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select is_admin from profiles where id = auth.uid()), false) $$;
create function can_access(d text) returns boolean language sql stable security definer set search_path = public as
$$ select is_admin() or exists(select 1 from memberships where user_id = auth.uid() and dept_id = d) $$;

create function join_dept(d text, pass text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
begin
  if auth.uid() is null then return false; end if;
  if (select count(*) from attempts where user_id = auth.uid() and at > now() - interval '15 minutes') >= 5
    then raise exception 'محاولات كتير، استنى ربع ساعة'; end if;
  if exists(select 1 from dept_secrets where dept_id = d and hash = crypt(pass, hash)) then
    insert into memberships values (auth.uid(), d) on conflict do nothing;
    return true;
  end if;
  insert into attempts (user_id) values (auth.uid());
  return false;
end $$;

create function set_dept_password(d text, pass text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not is_admin() then raise exception 'للإدارة فقط'; end if;
  if length(pass) < 8 then raise exception 'الباسورد 8 حروف على الأقل'; end if;
  insert into dept_secrets values (d, crypt(pass, gen_salt('bf')))
    on conflict (dept_id) do update set hash = excluded.hash;
  delete from memberships where dept_id = d; -- الكل يدخل بالباسورد الجديد
end $$;

alter table profiles enable row level security;
alter table departments enable row level security;
alter table dept_secrets enable row level security;
alter table memberships enable row level security;
alter table fields enable row level security;
alter table records enable row level security;
alter table attempts enable row level security;

create policy p1 on profiles for select using (id = auth.uid() or is_admin());
create policy d1 on departments for select to authenticated using (true);
create policy m1 on memberships for select using (user_id = auth.uid() or is_admin());
create policy f1 on fields for select using (can_access(dept_id));
create policy f2 on fields for all using (is_admin()) with check (is_admin());
create policy r1 on records for select using (can_access(dept_id));
create policy r2 on records for insert with check (can_access(dept_id) and created_by = auth.uid());
create policy r3 on records for delete using (is_admin());

insert into departments values
('admin','الإدارة','🏢','#3b4cca',1), ('secretary','السكرتارية','🗂️','#8e44ad',2),
('hr','الموارد البشرية','👥','#d6336c',3), ('attendance','الحضور والانصراف','🕘','#0b7285',4),
('workers','العمال','👷','#b35c00',5), ('production','الإنتاج','🏭','#c92a2a',6),
('quality','الجودة','✅','#2b8a3e',7), ('products','المنتجات','📦','#5f3dc4',8),
('stock','المخازن','🏬','#7c5c2e',9), ('customers','العملاء','🤝','#1971c2',10),
('drivers','السائقين','🚚','#087f5b',11), ('shipping','حركة الشحن','🛣️','#a61e4d',12),
('security','الأمن','🛡️','#343a40',13), ('cameras','الكاميرات','📹','#5c6370',14);

-- بنود جاهزة لكل قسم (الإدارة تقدر تزود)
insert into fields (dept_id, label, type, created_at)
select d, l, t, now() + (row_number() over ()) * interval '1 ms' from (values
('admin','القرار',  'text'),('admin','التاريخ','date'),
('secretary','الموضوع','text'),('secretary','الموعد','date'),
('hr','اسم الموظف','text'),('hr','الوظيفة','text'),('hr','المرتب','number'),
('attendance','الاسم','text'),('attendance','التاريخ','date'),('attendance','حضور','time'),('attendance','انصراف','time'),
('workers','اسم العامل','text'),('workers','الوردية','text'),
('production','المنتج','text'),('production','الكمية','number'),('production','التاريخ','date'),
('quality','رقم التشغيلة','text'),('quality','النتيجة','text'),
('products','اسم المنتج','text'),('products','السعر','number'),
('stock','الصنف','text'),('stock','وارد','number'),('stock','منصرف','number'),
('customers','اسم العميل','text'),('customers','التليفون','text'),
('drivers','اسم السائق','text'),('drivers','رقم العربية','text'),
('shipping','العميل','text'),('shipping','السائق','text'),('shipping','الحالة','text'),
('security','البلاغ','text'),('security','الوقت','time'),
('cameras','مكان الكاميرا','text'),('cameras','رابط البث','url')
) as x(d,l,t);
