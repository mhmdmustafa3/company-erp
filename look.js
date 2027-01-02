// قائمة المحادثات الملونة، الشريط العائم، وتحليل البيانات
let lastY = 0;
addEventListener('scroll', () => { document.body.classList.toggle('down', scrollY > lastY && scrollY > 80); lastY = scrollY; }, { passive: true });

const hue = text => [...text].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);
const preview = body => !body ? '' : body.startsWith('https://meet.') ? '📞 مكالمة' : body.startsWith('https://maps.') ? '📍 موقع' : body;

people = async () => {
  const list = await dmList();
  const rows = list.map(p => {
    const avatar = h('span', { className: 'avatar', textContent: p.name.trim()[0] });
    avatar.style.background = `linear-gradient(135deg,hsl(${hue(p.code)} 75% 55%),hsl(${hue(p.code) + 50} 70% 40%))`;
    const row = button('', () => dm({ id: p.id, name: p.name }), 'chat-row');
    row.append(avatar, h('span', { className: 'mid' }, h('strong', { textContent: p.name }),
      h('small', { textContent: p.last_at ? preview(p.last_body) : `${p.code} · ابدأ محادثة` })),
      p.unread ? h('span', { className: 'new', textContent: p.unread }) : null);
    return row;
  });
  const top = header('💬 المحادثات', true), page = h('div', { className: 'wrap' }, rows);
  [top, page].forEach(el => el.style.setProperty('--c', '#7c3aed'));
  show(top, page);
};

ICONS['📈'] = ['#22d3ee', P('M4 20V4M4 20h16M7 15l4-5 3 3 5-7')];
const num = v => Number(v || 0).toLocaleString('en', { maximumFractionDigits: 0 });

async function analytics() {
  const a = check(await db.rpc('analytics'));
  const months = a.months.map(m => ({ ...m, profit: m.sales - m.purchases - m.salaries - m.expenses }));
  const now = months.at(-1), before = months.at(-2);
  const change = before.sales ? Math.round((now.sales - before.sales) / before.sales * 100) : null;
  const kpi = (label, value, color) => { const el = h('div', { className: 'kpi' }, label, h('b', { textContent: value })); el.style.setProperty('--k', color); return el; };
  const max = Math.max(1, ...months.flatMap(m => [m.sales, m.purchases]));
  const bar = (value, color) => h('i', { style: `height:${value / max * 100}%;background:${color}` });
  const meters = (list, color) => {
    const top = Math.max(1, ...list.map(x => +x.value));
    return list.length ? list.map(x => [h('div', { textContent: `${x.name}: ${num(x.value)}` }),
      h('div', { className: 'meter' }, h('i', { style: `width:${x.value / top * 100}%;background:${color}` }))]) : h('p', { textContent: 'لا توجد بيانات بعد' });
  };
  const box = (title, ...content) => h('div', { className: 'box' }, h('h3', { textContent: title }), content);
  const insights = [
    change === null ? 'لا توجد مبيعات للشهر السابق للمقارنة' : `المبيعات ${change >= 0 ? 'زادت' : 'قلت'} ${Math.abs(change)}% عن الشهر اللي فات (الشهر الحالي لسه ما خلصش)`,
    now.profit < 0 ? '⚠ مصروفات الشهر أعلى من المبيعات' : `✅ صافي الشهر التقريبي ${num(now.profit)} ج.م`,
    a.low.length ? `⚠ ${a.low.length} صنف وصل حد إعادة الطلب` : '✅ لا توجد أصناف تحت حد الطلب',
    a.top.length ? `🏆 الأكثر مبيعاً: ${a.top[0].name}` : null,
    a.counts.leaves ? `📅 ${a.counts.leaves} طلب إجازة منتظر` : null,
    a.counts.requests ? `📨 ${a.counts.requests} طلب أو استفسار عميل لم يُقفل` : null
  ].filter(Boolean);
  const exportCsv = () => {
    const rows = [['الشهر', 'المبيعات', 'المشتريات', 'المرتبات', 'المصروفات', 'الصافي'], ...months.map(m => [m.month, m.sales, m.purchases, m.salaries, m.expenses, m.profit])];
    h('a', { href: URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.join(',')).join('\r\n')], { type: 'text/csv' })), download: 'analytics.csv' }).click();
  };
  const top = header('📈 تحليل البيانات', true);
  const page = h('div', { className: 'wrap' },
    h('div', { className: 'kpis' }, kpi('مبيعات الشهر', num(now.sales), '#16a34a'), kpi('مشتريات الشهر', num(now.purchases), '#db2777'),
      kpi('صافي تقريبي', num(now.profit), '#7c3aed'), kpi('الموظفين / حضور اليوم', `${a.counts.employees} / ${a.counts.present}`, '#0891b2'),
      kpi('شحنات لم تصل', a.counts.shipments, '#ea580c'), kpi('طلبات إنتاج منتظرة', a.counts.production, '#dc2626')),
    box('🔎 ملخص تلقائي', insights.map(t => h('p', { textContent: t }))),
    box('المبيعات (أخضر) والمشتريات (وردي) · آخر 6 شهور', h('div', { className: 'chart', dir: 'ltr' }, months.map(m =>
      h('div', { className: 'col' }, h('div', { className: 'pair' }, bar(m.sales, '#22c55e'), bar(m.purchases, '#ec4899')), m.month.slice(2))))),
    box('أكثر المنتجات مبيعاً', meters(a.top, 'linear-gradient(90deg,#22c55e,#06b6d4)')),
    box('مصروفات الشهر', meters(a.expenses.map(x => ({ name: EXPENSES[x.name] || x.name, value: x.value })), 'linear-gradient(90deg,#f59e0b,#ef4444)')),
    box('أرصدة المخازن (عدد الوحدات)', meters(a.stock.map(x => ({ name: CATS[x.name] || x.name, value: x.value })), 'linear-gradient(90deg,#8b5cf6,#3b82f6)')),
    h('h3', { textContent: 'أصناف تحت حد الطلب' }), grid(['الصنف', 'الرصيد', 'حد الطلب'], a.low.map(x => [x.name, x.on_hand, x.reorder])),
    h('h3', { textContent: 'الأداء الشهري' }), grid(['الشهر', 'المبيعات', 'المشتريات', 'المرتبات', 'المصروفات', 'الصافي'],
      months.map(m => [m.month, num(m.sales), num(m.purchases), num(m.salaries), num(m.expenses), num(m.profit)])),
    h('p', {}, button('⬇ تصدير Excel', exportCsv), ' ', button('🖨 طباعة', () => window.print())));
  [top, page].forEach(el => el.style.setProperty('--c', '#0891b2'));
  show(top, page);
  // تحديث تلقائي كل دقيقتين طالما الصفحة مفتوحة
  setTimeout(() => page.isConnected && !document.hidden && analytics(), 120000);
}

const homeBeforeLook = home;
home = async () => {
  await homeBeforeLook();
  if (!isAdmin) return;
  app.querySelector('.wrap')?.append(button('📈 تحليل البيانات', () => analytics(), 'tile'));
  asApps();
};
