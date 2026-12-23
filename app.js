async function home() {
  mine = new Set(
    check(await db.from('memberships').select('dept_id').eq('user_id', user.id)).map(m => m.dept_id)
  );
  const tiles = await Promise.all(depts.filter(d => !d.parent).map(deptTile));
  show(header('لوحة التحكم'), h('div', { className: 'wrap grid' }, tiles));
}

async function deptTile(d) {
  const open = isAdmin || mine.has(d.id) || mine.has(d.parent);
  const count = open
    ? check(await db.from('records').select('*', { count: 'exact', head: true }).eq('dept_id', d.id))
    : '🔒';
  const tile = button('', () => open ? department(d) : lock(d), 'tile');
  tile.style.setProperty('--c', d.color);
  tile.append(`${d.icon} ${d.name}`, h('b', { textContent: count }));
  return tile;
}
