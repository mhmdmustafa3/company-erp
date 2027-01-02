create or replace function analytics() returns json language plpgsql stable security definer set search_path = public as $$
declare this date := date_trunc('month', now() at time zone 'Africa/Cairo')::date;
begin
  if not is_admin() then raise exception 'للإدارة فقط'; end if;
  return json_build_object(
    'months', (select json_agg(json_build_object('month', to_char(m, 'YYYY-MM'),
        'sales', (select coalesce(sum(l.qty*l.price),0) from order_lines l join orders o on o.id=l.order_id where o.kind='sale' and o.status='done' and date_trunc('month', o.done_at at time zone 'Africa/Cairo') = m),
        'purchases', (select coalesce(sum(l.qty*l.price),0) from order_lines l join orders o on o.id=l.order_id where o.kind='purchase' and o.status='done' and date_trunc('month', o.done_at at time zone 'Africa/Cairo') = m),
        'salaries', case when m = this then (select coalesce(sum(coalesce(y.net,i.salary,0)),0) from profiles p left join hr_info i on i.user_id=p.id left join payroll y on y.user_id=p.id and y.month=m::date where p.code is not null and p.active)
            else (select coalesce(sum(net),0) from payroll where month = m::date) end,
        'expenses', (select coalesce(sum(amount),0) from expenses where date_trunc('month', day) = m)) order by m)
      from generate_series(this::timestamp - interval '5 months', this::timestamp, interval '1 month') m),
    'top', (select coalesce(json_agg(t), '[]') from (select i.name, sum(l.qty) as value from order_lines l join orders o on o.id=l.order_id join items i on i.id=l.item_id where o.kind='sale' and o.status='done' group by i.name order by 2 desc limit 5) t),
    'expenses', (select coalesce(json_agg(t), '[]') from (select kind as name, sum(amount) as value from expenses where date_trunc('month', day) = this group by kind order by 2 desc) t),
    'stock', (select coalesce(json_agg(t), '[]') from (select i.category as name, sum(s.qty) as value from stock_moves s join items i on i.id=s.item_id where not i.archived group by i.category) t),
    'low', (select coalesce(json_agg(t), '[]') from (select i.name, coalesce(sum(s.qty),0) as on_hand, i.reorder_level as reorder from items i left join stock_moves s on s.item_id=i.id where not i.archived and i.reorder_level > 0 group by i.id having coalesce(sum(s.qty),0) <= i.reorder_level limit 50) t),
    'counts', json_build_object(
      'employees', (select count(*) from profiles where code is not null and active),
      'present', (select count(*) from attendance where day = (now() at time zone 'Africa/Cairo')::date),
      'leaves', (select count(*) from leaves where status='pending'),
      'shipments', (select count(*) from shipments where status <> 'delivered'),
      'production', (select count(*) from prod_requests where status='new'),
      'requests', (select count(*) from store_requests where status='new')));
end $$;
revoke execute on function analytics() from public, anon;
grant execute on function analytics() to authenticated;
notify pgrst, 'reload schema';
