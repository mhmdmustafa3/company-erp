// المخازن الأربعة، أذونات كل مخزن، وربط الإنتاج بالتصنيع
Object.assign(CATS, { finished: 'منتج تام', fin_mat: 'مواد تصنيع المنتج التام', raw: 'مواد خام', raw_mfg: 'منتج تصنيع مواد خام' });
const WH = { stock_finished: 'finished', stock_fin_mat: 'fin_mat', stock_raw: 'raw', stock_raw_mfg: 'raw_mfg' };
for (const [id, cat] of Object.entries(WH)) VIEWS[id] = { kind: 'purchase', wh: true, cat };
const OLD = ['stock_in', 'stock_out', 'stock_check', 'item_codes', 'stock_sales', 'stock_purchases', 'drivers', 'workers'];

function screen(d, title, back, ...content) {
  const top = header(title, true);
  const page = h('div', { className: 'wrap' }, back ? h('p', {}, button('رجوع', back)) : null, content);
  [top, page].forEach(el => el.style.setProperty('--c', d.color));
  show(top, page);
  return page;
}

// إذن استلام (in) أو صرف (out)
async function voucher(d, dir) {
  const cat = WH[d.id], name = dir === 'in' ? 'إذن استلام' : 'إذن صرف';
  const items = (await stockItems()).filter(i => i.category === cat);
  const orders = check(await db.from('orders').select('*, order_lines(qty, items(code, name, category))')
    .eq('kind', dir === 'in' ? 'purchase' : 'sale').eq('status', 'confirmed').order('id')).filter(o => inCat(o, cat));
  const moves = items.length ? check(await db.from('stock_moves').select('*, items(code, name)')
    .in('item_id', items.map(i => i.id)).order('id', { ascending: false }).limit(200))
    .filter(m => dir === 'in' ? m.qty > 0 : m.qty < 0) : [];
  const item = h('select', {}, items.map(i => h('option', { value: i.id, textContent: `${i.code} - ${i.name} (رصيد ${i.on_hand})` })));
  const qty = h('input', { type: 'number', min: '0.001', step: 'any', placeholder: 'العدد', required: true });
  const partner = h('input', { placeholder: dir === 'in' ? 'وارد من' : 'المستلم', required: true });
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    if (!item.value || !confirm(`تأكيد ${name}؟`)) return;
    e.submitter.disabled = true;
    const { error } = await db.rpc('voucher', { p_item: +item.value, p_qty: dir === 'in' ? +qty.value : -qty.value, p_partner: partner.value });
    if (error) { e.submitter.disabled = false; return alert(error.message); }
    voucher(d, dir);
  } }, item, qty, partner, h('button', { className: 'main', textContent: `حفظ ${name}` }));
  const issues = dir === 'out' ? check(await db.from('material_issues').select('*, items(name)').order('id', { ascending: false }).limit(100))
    .filter(x => (x.dept_id === 'mfg_finished' ? 'fin_mat' : 'raw') === cat) : [];
  screen(d, `${dir === 'in' ? '📥' : '📤'} ${name}`, () => department(d),
    issues.filter(x => x.status === 'new').map(x => h('div', { className: 'box' }, h('h3', { textContent: `إذن صرف تصنيع #${x.id} · ${x.items.name} × ${x.qty}` }),
      x.inputs.map(m => h('p', { textContent: `${m.name}: ${m.qty}` })),
      button('تأكيد صرف الخامات', async () => {
        if (!confirm('تأكيد الصرف؟ الخامات هتتخصم والمنتج هيتضاف')) return;
        check(await db.rpc('confirm_issue', { p_id: x.id }));
        voucher(d, dir);
      }, 'main'), ' ', button('إلغاء الإذن', async () => {
        if (!confirm('إلغاء إذن الصرف؟')) return;
        check(await db.rpc('cancel_issue', { p_id: x.id }));
        voucher(d, dir);
      }))),
    issues.length ? [h('h3', { textContent: 'سجل أذونات صرف التصنيع' }),
      grid(['رقم', 'المنتج', 'الكمية', 'الخامات', 'الحالة'], issues.map(x => [x.id, x.items.name, x.qty, materials(x), ISSUE[x.status]]))] : null,
    orders.map(o => h('div', { className: 'box' },
      h('h3', { textContent: `${dir === 'in' ? 'أمر شراء' : 'أمر بيع'} #${o.id} · ${o.partner}` }),
      o.order_lines.map(l => h('p', { textContent: `${l.items.code} - ${l.items.name}: ${l.qty}` })),
      button(dir === 'in' ? 'تأكيد الاستلام' : 'تأكيد الصرف', async () => {
        if (!confirm('تأكيد؟ الرصيد سيتغير')) return;
        check(await db.rpc('complete_order', { p_id: o.id }));
        voucher(d, dir);
      }, 'main'))),
    h('div', { className: 'box' }, h('h3', { textContent: `${name} يدوي` }), form),
    grid(['التاريخ', 'الصنف', 'العدد', 'البيان'], moves.map(m =>
      [new Date(m.created_at).toLocaleDateString('ar-EG'), `${m.items.code} - ${m.items.name}`, Math.abs(m.qty), m.order_id ? `أمر #${m.order_id}` : m.note || ''])));
}

// طلبات الإنتاج: يطلبها الإنتاج وينفذها التصنيع
async function requests(categories) {
  return check(await db.from('prod_requests').select('*, items(code, name, category), material_issues(status)').order('id', { ascending: false }).limit(50))
    .filter(r => categories.includes(r.items.category));
}
const requestState = r => r.status === 'new' ? '⏳ منتظر التصنيع' : ISSUE[r.material_issues.at(-1)?.status] || '📤 اتبعت للمخزن';
const requestLine = r => `#${r.id} · ${r.items.name}: ${r.qty} · ${requestState(r)}`;

const homeBeforeWh = home;
home = async () => {
  depts = depts.filter(d => !OLD.includes(d.id));
  await homeBeforeWh();
};

const departmentBeforeWh = department;
department = async d => {
  const fab = () => button('💬', () => chat(d), 'main fab');
  if (d.id === 'stock' || d.id === 'rawstore') {
    const tiles = await Promise.all(depts.filter(x => x.parent === d.id && WH[x.id]).map(deptTile));
    screen(d, `${d.icon} ${d.name}`, null, h('div', { className: 'grid' }, tiles), fab());
    asApps();
    await markNotices();
    return showNotices(d);
  }
  if (WH[d.id]) {
    const parent = depts.find(x => x.id === d.parent);
    screen(d, `${d.icon} ${d.name}`, () => department(parent),
      h('div', { className: 'actions' }, button('📊 شيت الأرصدة', () => itemsView(d), 'main'),
        button('📥 إذن استلام', () => voucher(d, 'in'), 'main'), button('📤 إذن صرف', () => voucher(d, 'out'), 'main')), fab());
    await markNotices();
    return showNotices(d);
  }
  await departmentBeforeWh(d);
  const page = app.querySelector('.wrap');
  if (d.id === 'production') {
    const items = (await stockItems()).filter(i => i.category === 'finished' || i.category === 'raw_mfg');
    const item = h('select', {}, items.map(i => h('option', { value: i.id,
      textContent: `${i.name} (رصيد ${i.on_hand}، مطلوب للبيع ${i.reserved})` })));
    const qty = h('input', { type: 'number', min: '0.001', step: 'any', placeholder: 'الكمية', required: true });
    const list = await requests(['finished', 'raw_mfg']);
    page.prepend(h('div', { className: 'box' }, h('h3', { textContent: 'طلب تصنيع جديد' }), h('form', { onsubmit: async e => {
      e.preventDefault();
      check(await db.from('prod_requests').insert({ item_id: +item.value, qty: +qty.value }));
      department(d);
    } }, item, qty, h('button', { className: 'main', textContent: 'إرسال للتصنيع' })),
      grid(['رقم', 'المنتج', 'الكمية', 'التاريخ', 'الحالة'], list.map(r =>
        [r.id, r.items.name, r.qty, new Date(r.created_at).toLocaleDateString('ar-EG'), requestState(r)]))));
  }
  if (MFG[d.id]) {
    const list = (await requests([MFG[d.id]])).filter(r => r.status === 'new');
    page.prepend(...list.map(r => h('div', { className: 'box' }, h('strong', { textContent: requestLine(r) }),
      h('p', {}, button('تنفيذ الطلب حسب المكونات', async () => {
        if (!confirm('تنفيذ الطلب وخصم الخامات؟')) return;
        check(await db.rpc('run_request', { p_id: r.id }));
        department(d);
      }, 'main')))));
  }
};

// شيت كل مخزن: أصنافه فقط، مع التصدير
const itemsBeforeWh = itemsView;
itemsView = async (d, cat) => {
  await itemsBeforeWh(d, cat);
  if (!WH[d.id]) return;
  app.querySelector('header strong').textContent = `📊 أرصدة ${CATS[WH[d.id]]}`;
  app.querySelector('.wrap form select').hidden = true;
  app.querySelector('.wrap form').closest('.box').after(button('⬇ تصدير Excel', () => {
    const csv = [...app.querySelectorAll('.wrap table tr')].map(tr => [...tr.cells].slice(1, 8)
      .map(c => `"${c.textContent.replace(/^[=+@]/, "'$&").replaceAll('"', '""')}"`).join(',')).join('\r\n');
    h('a', { href: URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })), download: `${d.name}.csv` }).click();
  }));
};

// المبيعات والمشتريات: الأرصدة للعرض فقط
const itemsBeforeReadOnly = itemsView;
itemsView = async (d, cat) => {
  await itemsBeforeReadOnly(d, cat);
  if (!['sales', 'purchases'].includes(d.id)) return;
  app.querySelector('.wrap form')?.closest('.box').remove();
  app.querySelectorAll('.wrap table tr').forEach(tr => [8, 7, 0].forEach(n => tr.cells[n]?.remove()));
};

// الشحن والسائقين: الشحنات تظهر مباشرة. التصنيع: الأيقونات فقط
const departmentBeforeShip = department;
department = async d => {
  if (d.id === 'shipping' || d.id === 'drivers') {
    await shipments(d);
    app.querySelector('.wrap > button')?.remove();
    app.querySelector('.wrap').append(button('💬', () => chat(d), 'main fab'));
    await markNotices();
    return showNotices(d);
  }
  await departmentBeforeShip(d);
  if (d.id === 'products') app.querySelectorAll('.wrap > .box:not(.grid)').forEach(el => {
    if (el.querySelector('form')) el.remove();
  });
};
