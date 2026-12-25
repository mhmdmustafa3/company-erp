alter table items add column if not exists sale_price numeric not null default 0 check (sale_price >= 0), add column if not exists in_store boolean not null default false;
create table if not exists store_requests (id bigint generated always as identity primary key, token uuid not null unique default gen_random_uuid(), kind text not null check (kind in ('order','support')), name text not null, phone text not null, message text not null default '', lines jsonb not null default '[]', total numeric not null default 0, reply text check (length(reply) <= 1000), status text not null default 'new' check (status in ('new','done')), created_at timestamptz not null default now());
alter table store_requests enable row level security;
revoke all on store_requests from anon, authenticated;
grant select on store_requests to authenticated;
grant update (reply, status) on store_requests to authenticated;
create or replace function store_staff() returns boolean language sql stable security definer set search_path = public as $$ select can_access('customers') or can_access('sales') $$;
drop policy if exists st1 on store_requests; create policy st1 on store_requests for select using (store_staff());
drop policy if exists st2 on store_requests; create policy st2 on store_requests for update using (store_staff()) with check (store_staff());

create or replace function store_products() returns table (id bigint, name text, unit text, price numeric) language sql stable security definer set search_path = public as
$$ select id, name, unit, sale_price from items where in_store and sale_price > 0 and category = 'finished' order by name $$;
create or replace function store_admin() returns table (id bigint, code text, name text, price numeric, in_store boolean) language sql stable security definer set search_path = public as
$$ select id, code, name, sale_price, in_store from items where category = 'finished' and store_staff() order by code $$;
create or replace function set_store(p_item bigint, p_price numeric, p_show boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not store_staff() then raise exception 'غير مسموح'; end if;
  update items set sale_price = p_price, in_store = p_show where id = p_item;
end $$;

create or replace function store_submit(p_kind text, p_name text, p_phone text, p_message text, p_lines jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid; l jsonb := '[]'; s numeric := 0;
begin
  if p_kind not in ('order','support') or length(trim(p_name)) not between 2 and 80 or p_phone !~ '^[0-9+ ]{8,16}$'
    or length(coalesce(p_message,'')) > 1000 or jsonb_array_length(p_lines) > 30 then raise exception 'راجع الاسم ورقم الموبايل'; end if;
  if (select count(*) from store_requests where phone = p_phone and created_at > now() - interval '1 hour') >= 5
    or (select count(*) from store_requests where created_at > now() - interval '1 hour') >= 100 then raise exception 'حاول مرة تانية بعد شوية'; end if;
  if p_kind = 'order' then
    select coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'qty', (x->>'qty')::numeric, 'price', i.sale_price)), '[]'), coalesce(sum(i.sale_price * (x->>'qty')::numeric), 0)
    into l, s from jsonb_array_elements(p_lines) x join items i on i.id = (x->>'item_id')::bigint
    where i.in_store and i.category = 'finished' and (x->>'qty')::numeric > 0 and (x->>'qty')::numeric <= 1000;
    if s = 0 then raise exception 'السلة فاضية'; end if;
  end if;
  insert into store_requests (kind, name, phone, message, lines, total) values (p_kind, trim(p_name), p_phone, coalesce(p_message,''), l, s) returning token into t;
  return t;
end $$;
create or replace function store_track(p_tokens uuid[]) returns table (kind text, status text, message text, lines jsonb, total numeric, reply text, created_at timestamptz) language sql stable security definer set search_path = public as
$$ select kind, status, message, lines, total, reply, created_at from store_requests where token = any(p_tokens[1:30]) order by id desc $$;

revoke execute on function store_products(), store_admin(), set_store(bigint,numeric,boolean), store_submit(text,text,text,text,jsonb), store_track(uuid[]) from public, anon;
grant execute on function store_products(), store_submit(text,text,text,text,jsonb), store_track(uuid[]) to anon, authenticated;
grant execute on function store_admin(), set_store(bigint,numeric,boolean) to authenticated;
