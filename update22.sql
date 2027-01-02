drop function if exists analytics();
create or replace function analytics(p_months int default 12) returns json language plpgsql stable security definer set search_path = public as $$
declare this date := date_trunc('month', now() at time zone 'Africa/Cairo')::date;
  since date := (date_trunc('month', now() at time zone 'Africa/Cairo') - make_interval(months => greatest(p_months,1) - 1))::date;
begin
  if not is_admin() then raise exception 'للإدارة فقط'; end if;
  return json_build_object(
    'months', (select json_agg(json_build_object('month', to_char(m,'YYYY-MM'),
      'sales', (select coalesce(sum(l.qty*l.price),0) from order_lines l join orders o on o.id=l.order_id where o.kind='sale' and o.status='done' and date_trunc('month', o.done_at at time zone 'Africa/Cairo')=m),
      'purchases', (select coalesce(sum(l.qty*l.price),0) from order_lines l join orders o on o.id=l.order_id where o.kind='purchase' and o.status='done' and date_trunc('month', o.done_at at time zone 'Africa/Cairo')=m),
      'salaries', case when m::date = this then (select coalesce(sum(coalesce(y.net,i.salary,0)),0) from profiles p left join hr_info i on i.user_id=p.id left join payroll y on y.user_id=p.id and y.month=this where p.code is not null and p.active)
        else (select coalesce(sum(net),0) from payroll where month=m::date) end,
      'expenses', (select coalesce(sum(amount),0) from expenses where date_trunc('month',day)=m)) order by m)
      from generate_series(since::timestamp, this::timestamp, interval '1 month') m),
    'sales_count', (select count(*) from orders where kind='sale' and status='done' and done_at >= since),
    'customers', (select coalesce(json_agg(t),'[]') from (select o.partner as name, sum(l.qty*l.price) as value from orders o join order_lines l on l.order_id=o.id where o.kind='sale' and o.status='done' and o.done_at>=since group by 1 order by 2 desc limit 7) t),
    'suppliers', (select coalesce(json_agg(t),'[]') from (select o.partner as name, sum(l.qty*l.price) as value from orders o join order_lines l on l.order_id=o.id where o.kind='purchase' and o.status='done' and o.done_at>=since group by 1 order by 2 desc limit 7) t),
    'products', (select coalesce(json_agg(t),'[]') from (select i.name, sum(l.qty) as value from orders o join order_lines l on l.order_id=o.id join items i on i.id=l.item_id where o.kind='sale' and o.status='done' and o.done_at>=since group by 1 order by 2 desc limit 7) t),
    'weekdays', (select coalesce(json_agg(t),'[]') from (select extract(dow from created_at at time zone 'Africa/Cairo')::int as day, count(*) as value from orders where kind='sale' and status<>'cancelled' and created_at>=since group by 1) t),
    'expenses', (select coalesce(json_agg(t),'[]') from (select kind as name, sum(amount) as value from expenses where day>=since group by 1 order by 2 desc) t),
    'vehicles', (select coalesce(json_agg(t),'[]') from (select vehicle as name, sum(amount) as value from expenses where vehicle is not null and day>=since group by 1 order by 2 desc limit 10) t),
    'shipments', (select coalesce(json_agg(t),'[]') from (select status as name, count(*) as value from shipments where created_at>=since group by 1) t),
    'stock', (select coalesce(json_agg(t),'[]') from (select i.category as name, sum(s.qty) as value from stock_moves s join items i on i.id=s.item_id where not i.archived group by 1) t),
    'low', (select coalesce(json_agg(t),'[]') from (select i.name, coalesce(sum(s.qty),0) as value from items i left join stock_moves s on s.item_id=i.id where not i.archived and i.reorder_level>0 group by i.id having coalesce(sum(s.qty),0)<=i.reorder_level limit 10) t),
    'production', (select coalesce(json_agg(t),'[]') from (select i.name, sum(p.qty) as value from productions p join items i on i.id=p.item_id where p.created_at>=since group by 1 order by 2 desc limit 7) t),
    'staff', (select coalesce(json_agg(t),'[]') from (select coalesce(d.name,'بدون قسم') as name, count(*) as value from profiles p left join departments d on d.id=p.dept_id where p.code is not null and p.active group by 1) t),
    'attendance', (select coalesce(json_agg(t),'[]') from (select coalesce(p.name,p.code,'الإدارة') as name, count(*) as value from attendance a join profiles p on p.id=a.user_id where a.day>=since group by p.id order by 2 desc limit 15) t),
    'qc', (select json_build_object('passed', coalesce(sum(passed),0), 'failed', coalesce(sum(qty-passed),0)) from inspections where passed is not null and created_at>=since),
    'requests', (select coalesce(json_agg(t),'[]') from (select kind as name, count(*) as value from store_requests where created_at>=since group by 1) t));
end $$;
revoke execute on function analytics(int) from public, anon;
grant execute on function analytics(int) to authenticated;
notify pgrst, 'reload schema';
