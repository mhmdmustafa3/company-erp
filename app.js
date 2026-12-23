@@ -41,19 +41,21 @@ function header(title, back) {

async function home() {
  mine = new Set(check(await db.from('memberships').select('dept_id').eq('user_id', user.id)).map(m => m.dept_id));
  const tiles = await Promise.all(depts.map(async d => {
    const open = isAdmin || mine.has(d.id);
    const count = open
      ? check(await db.from('records').select('*', { count: 'exact', head: true }).eq('dept_id', d.id))
      : '🔒';
    const tile = button('', () => open ? department(d) : lock(d), 'tile');
    tile.style.setProperty('--c', d.color);
    tile.append(`${d.icon} ${d.name}`, h('b', { textContent: count }));
    return tile;
  }));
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

function lock(d) {
  const pass = h('input', { type: 'password', placeholder: 'باسورد القسم', required: true });
  const form = h('form', {
@@ -104,7 +106,11 @@ async function department(d) {
  const table = h('div', { className: 'scroll' }, h('table', {},
    h('thead', {}, h('tr', {}, fields.map(f => h('th', { textContent: f.label })), h('th'))), body));

  const subs = await Promise.all(depts.filter(x => x.parent === d.id).map(deptTile));
  const parent = depts.find(x => x.id === d.parent);
  const page = h('div', { className: 'wrap' },
    parent ? h('p', {}, button(`رجوع إلى ${parent.name}`, () => department(parent))) : null,
    subs.length ? h('div', { className: 'box grid' }, subs) : null,
    h('div', { className: 'box' }, add),
    h('div', { className: 'box' }, search, table),
    isAdmin ? adminPanel(d) : null);
