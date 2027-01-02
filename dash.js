// لوحة القيادة: تحليل كل بيانات الشركة
document.head.append(h('style', { textContent: `
  .dash{background:#f4f6f8;color:#27313a;min-height:100vh;max-width:1100px}
  .dash .card{background:#fff;border:1px solid #c9ced4;border-radius:10px;padding:14px;margin-bottom:12px;overflow:hidden}
  .dash h3{color:#3f3f46;border:0;padding:0 0 8px;margin:0 0 12px;background:linear-gradient(#27313a,#27313a) right bottom/55% 4px no-repeat}
  .dash .card:nth-of-type(even) h3{background-image:linear-gradient(#8fe3a8,#8fe3a8)}
  .dash .nums{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:12px}
  .dash .nums .card{margin:0;text-align:center} .dash .nums b{display:block;font-size:1.5rem}
  .donut{width:170px;height:170px;border-radius:50%;margin:0 auto 10px;display:grid;place-items:center}
  .donut div{width:108px;height:108px;border-radius:50%;background:#fff;display:grid;place-content:center;text-align:center;font-weight:800}
  .key{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;font-size:.85rem} .key i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-inline-end:4px}
  .hbar{display:grid;grid-template-columns:38% 1fr;gap:8px;align-items:center;font-size:.85rem;margin-bottom:6px}
  .hbar span:last-child{display:block;color:#fff;background:#27313a;border-radius:3px;padding:2px 6px;min-width:fit-content;white-space:nowrap}
  .vbars{display:flex;gap:6px;height:150px;align-items:flex-end} .vbars div{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;text-align:center;font-size:.65rem}
  .vbars i{display:block;background:#8fe3a8;border-radius:4px 4px 0 0}
  .dash select,.dash button{background:#fff;color:#27313a;border-color:#c9ced4}
  @media print{header,.fab,.dash .tools{display:none!important}}` }));

const DASH_COLORS = ['#27313a', '#8fe3a8', '#7b807d', '#38bdf8', '#f59e0b', '#ec4899', '#8b5cf6'];
let dashMonths = 12;
const dashNum = v => Number(v || 0).toLocaleString('en', { maximumFractionDigits: 0 });
const dashCard = (title, ...content) => h('div', { className: 'card' }, h('h3', { textContent: title }), content);
const noData = () => h('p', { textContent: 'لا توجد بيانات بعد' });

function donut(list, center) {
  const total = list.reduce((t, x) => t + +x.value, 0);
  if (!total) return noData();
  let at = 0;
  const parts = list.map((x, i) => `${DASH_COLORS[i % 7]} ${at}% ${at += x.value / total * 100}%`);
  const ring = h('div', { className: 'donut' }, h('div', {}, center, h('span', { textContent: dashNum(total) })));
  ring.style.background = `conic-gradient(${parts.join(',')})`;
  return [ring, h('div', { className: 'key' }, list.map((x, i) => h('span', {}, h('i', { style: `background:${DASH_COLORS[i % 7]}` }), `${x.name}: ${dashNum(x.value)}`)))];
}
function bars(list) {
  const max = Math.max(0, ...list.map(x => +x.value));
  return max ? list.map(x => h('div', { className: 'hbar' }, h('span', { textContent: x.name }),
    h('span', {}, h('span', { textContent: dashNum(x.value), style: `width:${Math.max(8, x.value / max * 100)}%` })))) : noData();
}
function area(months) {
  const max = Math.max(1, ...months.flatMap(m => [+m.sales, +m.purchases]));
  const points = key => months.map((m, i) => `${months.length > 1 ? i / (months.length - 1) * 300 : 150},${120 - m[key] / max * 110}`).join(' ');
  const svg = h('div', { dir: 'ltr' });
  svg.innerHTML = `<svg viewBox="0 0 300 122" style="width:100%">
    <polygon points="0,120 ${points('sales')} 300,120" fill="#8fe3a8aa"/><polyline points="${points('sales')}" fill="none" stroke="#16a34a" stroke-width="2"/>
    <polyline points="${points('purchases')}" fill="none" stroke="#27313a" stroke-width="2"/></svg>`;
  return [svg, h('div', { className: 'key', dir: 'ltr' }, h('span', { textContent: months[0].month }), h('span', { textContent: '🟢 مبيعات   ⚫ مشتريات' }), h('span', { textContent: months.at(-1).month }))];
}

analytics = async () => {
  const { data: a, error } = await db.rpc('analytics', { p_months: dashMonths });
  if (error) return alert(error.code === 'PGRST202' ? 'لازم تشغّل ملف update22.sql في Supabase الأول' : error.message);
  const sum = key => a.months.reduce((t, m) => t + +m[key], 0);
  const sales = sum('sales'), purchases = sum('purchases'), salaries = sum('salaries'), expenses = sum('expenses');
  const named = (list, map) => list.map(x => ({ name: map[x.name] || x.name, value: x.value }));
  const costs = [{ name: 'مشتريات', value: purchases }, { name: 'مرتبات', value: salaries }, ...named(a.expenses, EXPENSES)];
  const period = h('select', { onchange: () => { dashMonths = +period.value; analytics(); } },
    [[1, 'الشهر الحالي'], [3, 'آخر 3 شهور'], [6, 'آخر 6 شهور'], [12, 'آخر سنة']].map(([value, textContent]) => h('option', { value, textContent, selected: value === dashMonths })));
  const number = (label, value) => h('div', { className: 'card' }, label, h('b', { textContent: value }));
  const exportCsv = () => {
    const rows = [['الشهر', 'المبيعات', 'المشتريات', 'المرتبات', 'المصروفات'], ...a.months.map(m => [m.month, m.sales, m.purchases, m.salaries, m.expenses]),
      [], ['أكثر العملاء شراءً'], ...a.customers.map(x => [x.name, x.value]), [], ['أكثر المنتجات مبيعاً'], ...a.products.map(x => [x.name, x.value])];
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/^[=+@]/, "'$&").replaceAll('"', '""')}"`).join(',')).join('\r\n');
    h('a', { href: URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })), download: 'dashboard.csv' }).click();
  };
  const days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const maxDay = Math.max(1, ...a.weekdays.map(x => x.value));
  const top = header('📈 لوحة القيادة', true);
  const page = h('div', { className: 'wrap dash' },
    h('p', { className: 'tools' }, period, ' ', button('⬇ Excel', exportCsv), ' ', button('🖨 طباعة', () => window.print())),
    h('div', { className: 'nums' }, number('المبيعات', dashNum(sales)), number('المشتريات', dashNum(purchases)), number('المرتبات', dashNum(salaries)),
      number('مصروفات التشغيل', dashNum(expenses)), number('الصافي التقريبي', dashNum(sales - purchases - salaries - expenses)), number('أوامر البيع', a.sales_count)),
    dashCard('حركة المبيعات والمشتريات', area(a.months)),
    dashCard('توزيع تكاليف الشركة', donut(costs.filter(x => +x.value > 0), 'الإجمالي')),
    dashCard('🏆 أكثر العملاء شراءً', bars(a.customers)),
    dashCard('📦 أكثر المنتجات مبيعاً (بالعدد)', bars(a.products)),
    dashCard('🚚 أكبر الموردين', bars(a.suppliers)),
    dashCard('أوامر البيع حسب أيام الأسبوع', h('div', { className: 'vbars' }, days.map((name, i) => {
      const value = a.weekdays.find(x => x.day === i)?.value || 0;
      return h('div', {}, value || '', h('i', { style: `height:${value / maxDay * 100}px` }), name);
    }))),
    dashCard('حالة الشحنات', donut(named(a.shipments, SHIP), 'الشحنات')),
    dashCard('أرصدة المخازن (وحدات)', donut(named(a.stock, CATS), 'الوحدات')),
    dashCard('⚠ أصناف وصلت حد الطلب', a.low.length ? bars(a.low) : h('p', { textContent: 'لا يوجد' })),
    dashCard('🏭 الإنتاج', bars(a.production)),
    dashCard('🚗 تكلفة العربيات (بنزين وصيانة)', bars(a.vehicles)),
    dashCard('👥 الموظفين حسب القسم', donut(a.staff, 'الموظفين')),
    dashCard('أيام الحضور لكل موظف', bars(a.attendance)),
    dashCard('🔍 الفحص', donut([{ name: 'مقبول', value: a.qc.passed }, { name: 'مرفوض', value: a.qc.failed }], 'المفحوص')),
    dashCard('📨 طلبات العملاء', donut(named(a.requests, { order: 'طلبات شراء', support: 'استفسارات وشكاوى' }), 'الإجمالي')));
  show(top, page);
};
