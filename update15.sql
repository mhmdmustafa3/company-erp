-- طلبات المتجر: ربطها بأمر البيع
alter table store_requests add column if not exists order_id bigint references orders;
update store_requests r set order_id = (select min(o.id) from orders o where o.note like 'من المتجر · ' || r.phone || '%' and o.created_at >= r.created_at) where r.kind = 'order' and r.order_id is null;

create or replace function convert_request(p_id bigint) returns bigint language plpgsql security definer set search_path = public as $$
declare r store_requests; oid bigint;
begin
  if not can_access('sales') then raise exception 'التأكيد للمبيعات أو الإدارة'; end if;
  select * into r from store_requests where id = p_id for update;
  if r.id is null or r.kind <> 'order' or r.order_id is not null then raise exception 'الطلب اتأكد قبل كده'; end if;
  insert into orders (kind, partner, note) values ('sale', r.name, 'من المتجر · ' || r.phone || ' · ' || r.message) returning id into oid;
  insert into order_lines (order_id, item_id, qty, price)
  select oid, i.id, (x->>'qty')::numeric, (x->>'price')::numeric from jsonb_array_elements(r.lines) x
  cross join lateral (select id from items where id = (x->>'item_id')::bigint or (x->>'item_id' is null and name = x->>'name') limit 1) i;
  if not found then raise exception 'المنتجات غير موجودة'; end if;
  update store_requests set order_id = oid, status = 'done', reply = coalesce(nullif(reply, ''), 'تم تأكيد طلبك وجاري تجهيزه') where id = p_id;
  return oid;
end $$;

-- المحادثات الخاصة
alter table dms add column if not exists read_at timestamptz;
update dms set read_at = now() where read_at is null;
create or replace function dm_read(p_other uuid) returns void language sql security definer set search_path = public as
$$ update dms set read_at = now() where to_id = auth.uid() and user_id = p_other and read_at is null $$;
create or replace function dm_list() returns table (id uuid, code text, name text, last_body text, last_at timestamptz, unread int) language sql stable security definer set search_path = public as $$
select p.id, coalesce(p.code,'ADMIN'), coalesce(p.name,'الإدارة'),
  coalesce(nullif(m.body,''), case when m.voice is not null then '🎤 رسالة صوتية' when m.image is not null then '📷 صورة' end), m.created_at,
  (select count(*)::int from dms u where u.to_id = auth.uid() and u.user_id = p.id and u.read_at is null)
from profiles p
left join lateral (select * from dms x where (x.user_id = auth.uid() and x.to_id = p.id) or (x.to_id = auth.uid() and x.user_id = p.id) order by x.id desc limit 1) m on true
where auth.uid() is not null and p.id <> auth.uid() and p.active and (p.code is not null or p.is_admin)
order by m.created_at desc nulls last, 2 $$;

-- تنبيهات المعلومات تختفي بعد رؤيتها
create table if not exists notice_seen (user_id uuid not null default auth.uid(), dept text not null, at timestamptz not null default now(), primary key (user_id, dept));
alter table notice_seen enable row level security;
create or replace function mark_seen(p_dept text) returns void language sql security definer set search_path = public as
$$ insert into notice_seen (user_id, dept) select auth.uid(), p_dept where auth.uid() is not null on conflict (user_id, dept) do update set at = now() $$;

create or replace function notices() returns table (dept text, label text, total int) language sql stable security definer set search_path = public as $$
select * from notices_base() b where b.dept not in ('drivers','workers') and b.label not in ('تم توصيلها آخر 24 ساعة','شحنات وصلت للعملاء')
union all select * from (
  select 'hr', 'طلبات إجازة منتظرة', count(*)::int from leaves where status = 'pending' and can_access('hr')
  union all select 'production', 'إنتاج جاهز للتسليم للمخزن', count(*)::int from productions where stage = 'made' and can_access('production')
  union all select wh_of(i.category), 'إنتاج منتظر الاستلام', count(*)::int from productions p join items i on i.id = p.item_id where p.stage = 'sent' and can_access(wh_of(i.category)) group by 1
  union all select t.dept, 'شحنات وصلت للعملاء', (select count(*)::int from shipments s where s.delivered_at > greatest(now() - interval '1 day',
      coalesce((select n.at from notice_seen n where n.user_id = auth.uid() and n.dept = t.dept), '-infinity')))
    from (values ('sales'), ('shipping'), ('stock_finished')) t(dept) where case t.dept when 'shipping' then ship_staff() else can_access(t.dept) end
) x(dept, label, total) where total > 0 $$;
revoke execute on function dm_list(), dm_read(uuid), mark_seen(text) from public, anon;
grant execute on function dm_list(), dm_read(uuid), mark_seen(text) to authenticated;
notify pgrst, 'reload schema';
