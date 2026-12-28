// التصميم الموحد، التحميل بدون وميض، الإشعارات المهمة
Object.assign(ICONS, {
  '🛍': ['#ff7ab8', P('M5 8h14l-1 13H6z M9 8a3 3 0 0 1 6 0')], '🏪': ['#e0b052', P('M4 10v10h16V10M3 10l2-6h14l2 6z M10 20v-5h4v5')],
  '📨': ['#e0b052', P('M5 5h14v16H5z M9 3h6v4H9z M9 12h6M9 16h6')], '📊': ['#5ee6a0', P('M3 4h18v16H3z M3 10h18M3 15h18M10 10v10')],
  '🔔': ['#ffd84d', P('M6 17V11a6 6 0 0 1 12 0v6l2 2H4z M10 21h4')], '🗑': ['#ff7b7b', P('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13')]
});
const icon = key => { const s = h('span'); s.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[key][1]}</svg>`; return s.firstChild; };

function dress() {
  const head = app.querySelector('header');
  document.body.style.setProperty('--c', head?.style.getPropertyValue('--c') || '#10b981');
  app.querySelectorAll('button:not(.tile):not(.fab):not(.dressed)').forEach(b => {
    b.classList.add('dressed');
    if (b.textContent === 'خروج') b.classList.add('out');
    if (b.textContent.includes('شيتات فاضية')) return (b.closest('p') || b).remove();
    const [first, ...rest] = b.textContent.split(' ');
    const key = first.replace('\ufe0f', '');
    if (ICONS[key] && rest.length) b.replaceChildren(icon(key), rest.join(' '));
  });
}
new MutationObserver(dress).observe(app, { childList: true, subtree: true });

// الأرقام الحمراء للأمور المهمة فقط
let notices = [];
async function markNotices() {
  const { data } = await db.rpc('notices');
  notices = data || [];
  app.querySelectorAll('.tile.app').forEach(tile => {
    tile.querySelector('.badge')?.remove();
    const label = tile.querySelector('.lbl').textContent;
    const dept = depts.find(d => d.name.replace('مخازن: ', '') === label);
    const count = notices.filter(n => dept && (n.dept === dept.id || depts.find(x => x.id === n.dept)?.parent === dept.id)).reduce((t, n) => t + n.total, 0);
    if (count) tile.querySelector('.ico').append(h('span', { className: 'badge', textContent: count }));
  });
}
// إشعارات القسم تظهر داخله
async function showNotices(d) {
  const page = app.querySelector('.wrap');
  if (!page) return;
  const mine = notices.filter(n => n.dept === d.id || (n.dept !== d.id && depts.find(x => x.id === n.dept)?.parent === d.id));
  const boxes = mine.filter(n => n.dept !== 'stock').map(n => h('div', { className: 'box' },
    n.dept === d.id ? h('strong', { textContent: `🔔 ${n.label}: ${n.total}` })
      : button(`🔔 ${n.label}: ${n.total}`, () => department(depts.find(x => x.id === n.dept)))));
  if (d.id === 'sales') {
    const { data } = await db.from('store_requests').select().eq('kind', 'order').is('order_id', null).order('id', { ascending: false });
    boxes.push(...(data || []).map(r => h('div', { className: 'box' },
      h('h3', { textContent: `طلب من المتجر: ${r.name}` }),
      h('p', {}, h('a', { href: `tel:${r.phone}`, textContent: r.phone }), ` · ${r.message}`),
      r.lines.map(l => h('p', { textContent: `${l.name} × ${l.qty}` })),
      h('p', { textContent: `الإجمالي: ${money(r.total)}` }),
      button('اعتماد وتحويل لأمر بيع', async () => {
        if (!confirm('تحويل الطلب لأمر بيع للمخازن؟')) return;
        check(await db.rpc('convert_request', { p_id: r.id }));
        department(d);
      }, 'main'))));
  }
  page.prepend(...boxes);
}

const homeBeforeUi = home;
home = async () => {
  await homeBeforeUi();
  await markNotices();
};
const departmentBeforeUi = department;
department = async d => {
  await departmentBeforeUi(d);
  if (['shipping', 'drivers'].includes(d.id))
    app.querySelector('.wrap')?.prepend(button('🚚 متابعة الشحنات', () => shipments(d), 'main'));
  const { count } = await db.from('fields').select('*', { count: 'exact', head: true }).eq('dept_id', d.id);
  if (!count) app.querySelectorAll('button').forEach(b => { if (b.textContent === 'شيت Excel') (b.closest('p') || b).remove(); });
  await markNotices();
  await showNotices(d);
};

// حذف سطر من الشيت (للإدارة)، والخانات كلها قابلة للتعديل مباشرة
const sheetBeforeUi = sheet;
sheet = async d => {
  await sheetBeforeUi(d);
  if (!isAdmin) return;
  const rows = check(await db.from('records').select('id').eq('dept_id', d.id).order('created_at').limit(1000));
  app.querySelectorAll('.sheet tbody tr').forEach((tr, n) => tr.append(h('td', {}, button('🗑', async () => {
    if (!rows[n] || !confirm('حذف السطر؟')) return;
    check(await db.from('records').delete().eq('id', rows[n].id));
    sheet(d);
  }))));
};

// إخفاء الصفحة حتى يكتمل تجهيزها
let busy = 0;
const smooth = render => async (...args) => {
  busy++;
  document.body.classList.add('loading');
  try { return await render(...args); }
  finally { if (!--busy) document.body.classList.remove('loading'); }
};
home = smooth(home);
department = smooth(department);

// خلفية شاشة الدخول
const authBeforeUi = authScreen;
authScreen = () => {
  authBeforeUi();
  const card = app.querySelector('.auth');
  if (!card) return;
  card.before(h('div', { className: 'backdrop', ariaHidden: 'true' }, Object.entries(ICONS).slice(0, 28).map(([key, [color]]) => {
    const tile = h('span', { className: 'ico' }, icon(key));
    tile.style.setProperty('--n', color);
    return tile;
  })));
};
