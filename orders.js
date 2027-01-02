// المبيعات والمشتريات والمخزون
const KINDS = {
  sale: { title: 'أمر بيع', partner: 'اسم العميل', done: '🚚 تم التجهيز والصرف' },
  purchase: { title: 'أمر شراء', partner: 'اسم المورد', done: '📥 تم الاستلام' }
};
const VIEWS = {
  sales: { kind: 'sale' }, purchases: { kind: 'purchase' },
  stock_out: { kind: 'sale', wh: true }, stock_in: { kind: 'purchase', wh: true },
  stock_raw: { kind: 'purchase', wh: true, cat: 'raw' }, stock_finished: { kind: 'purchase', wh: true, cat: 'finished' }
};
const CATS = { raw: 'مواد خام', finished: 'منتج تام' };
let purchaseCat = 'raw', saleCat = 'finished';
const inCat = (o, cat) => !cat || o.order_lines.some(l => l.items.category === cat);
const STATUS = { confirmed: '⏳ منتظر المخازن', done: '✅ تم', cancelled: '✖ ملغي' };
const stockItems = async () => check(await db.rpc('inventory'));

async function ordersView(d, page) {
  const view = VIEWS[d.id], kind = view.kind, k = KINDS[kind], warehouse = !!view.wh;
  const cat = d.id === 'purchases' ? purchaseCat : d.id === 'sales' ? saleCat : view.cat;
  const all = await stockItems();
  const items = all.filter(i => i.category === cat);
  const orders = check(await db.from('orders').select('*, order_lines(qty, price, items(code, name, unit, category))')
    .eq('kind', kind).eq('hidden', false).order('id', { ascending: false }).limit(100)).filter(o => inCat(o, cat));
  if (!warehouse) page.append(h('div', { className: 'actions' },
    (kind === 'sale' ? ['finished', 'raw_mfg'] : ['raw', 'fin_mat', 'finished']).map(key =>
      button(`${kind === 'sale' ? 'بيع' : 'شراء'} ${CATS[key]}`, () => { kind === 'sale' ? saleCat = key : purchaseCat = key; department(d); }, key === cat ? 'main' : ''))));

  if (!warehouse) {
    const lines = [];
    const fields = check(await db.from('fields').select().eq('dept_id', d.id).order('created_at'));
    const extras = fields.map(x => h('input', { type: x.type, placeholder: x.label, title: x.label }));
    const partner = h('input', { placeholder: k.partner, required: true });
    const note = h('input', { placeholder: 'ملاحظات (اختياري)' });
    const item = h('select', {}, items.map(i => h('option', { value: i.id,
      textContent: `${i.code} - ${i.name} (متاح ${i.on_hand - i.reserved})` })));
    const qty = h('input', { type: 'number', min: '0.001', step: 'any', placeholder: 'الكمية' });
    const price = h('input', { type: 'number', min: '0', step: 'any', placeholder: 'السعر' });
    const list = h('div');
    const paint = () => list.replaceChildren(...lines.map((l, n) =>
      h('p', {}, `${l.name} × ${l.qty} = ${(l.qty * l.price).toFixed(2)} `, button('✕', () => { lines.splice(n, 1); paint(); }))),
      h('strong', { textContent: `الإجمالي: ${lines.reduce((t, l) => t + l.qty * l.price, 0).toFixed(2)}` }));
    const addLine = () => {
      if (!item.value || !(+qty.value > 0)) return alert('اختار الصنف والكمية');
      const category = items.find(i => i.id === +item.value).category;
      if (lines.some(l => l.category !== category)) return alert('اعمل أمر منفصل لكل مخزن');
      lines.push({ category, item_id: +item.value, name: item.selectedOptions[0].textContent, qty: +qty.value, price: +price.value || 0 });
      qty.value = price.value = '';
      paint();
    };
    const submit = button('اعتماد وإرسال للمخازن', async () => {
      if (!partner.value.trim() || !lines.length) return alert(`اكتب ${k.partner} وضيف صنف على الأقل`);
      submit.disabled = true;
      const { error } = await db.rpc('create_order', { p_kind: kind, p_partner: partner.value, p_lines: lines,
        p_note: [note.value, ...extras.map(x => x.value && `${x.title}: ${x.value}`)].filter(Boolean).join(' · ') });
      if (error) { submit.disabled = false; return alert(error.message); }
      department(d);
    }, 'main');
    page.append(h('div', { className: 'box' }, h('h3', { textContent: `${k.title} جديد` }),
      h('form', { onsubmit: e => e.preventDefault() }, partner, note, ...extras, item, qty, price, button('➕ إضافة الصنف', addLine)),
      list, h('p', {}, submit), items.length ? null : h('p', { textContent: 'سجّل الأصناف أولاً من «الأصناف والأرصدة»' })));
  }

  const act = async (fn, question, id) => {
    if (!confirm(question)) return;
    check(await db.rpc(fn, { p_id: id }));
    department(d);
  };
  if (orders.length) page.append(grid(['رقم', k.partner.replace('اسم ', ''), 'التاريخ', 'الأصناف', 'الإجمالي', 'الحالة', ''], orders.map(o => [
    o.id, `${o.partner}${o.note ? ` (${o.note})` : ''}`, new Date(o.created_at).toLocaleDateString('ar-EG'),
    h('div', {}, o.order_lines.map(l => h('div', { textContent: `${l.items.name} × ${l.qty} (${l.price})` }))),
    o.order_lines.reduce((t, l) => t + l.qty * l.price, 0).toFixed(2), STATUS[o.status],
    o.status === 'confirmed' ? button('إلغاء', () => act('cancel_order', 'إلغاء الأمر؟', o.id)) : ''])));
  if (!orders.length) page.append(h('p', { textContent: 'لا توجد أوامر بعد' }));
}

async function itemsView(d, cat) {
  const items = (await stockItems()).filter(i => !cat || i.category === cat);
  const category = h('select', {}, Object.entries(CATS).map(([value, textContent]) => h('option', { value, textContent, selected: value === cat })));
  const code = h('input', { placeholder: 'كود الصنف', required: true });
  const name = h('input', { placeholder: 'اسم الصنف', required: true });
  const unit = h('select', { ariaLabel: 'وحدة القياس' }, ['قطعة', 'متر', 'كيلو', 'طن', 'لتر', 'علبة', 'كرتونة', 'لفة', 'لوح'].map(u => h('option', { value: u, textContent: `وحدة القياس: ${u}` })));
  const min = h('input', { type: 'number', min: '0', step: 'any', placeholder: 'حد إعادة الطلب' });
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    check(await db.from('items').insert({ code: code.value.trim(), name: name.value.trim(), unit: unit.value, reorder_level: +min.value || 0, category: category.value }));
    itemsView(d, cat);
  } }, code, name, category, unit, min, h('button', { className: 'main', textContent: 'إضافة صنف' }));
  const adjust = i => button('تسوية', async () => {
    const value = Number(prompt(`الكمية المضافة لـ ${i.name} (سالب للخصم)`));
    if (!value) return;
    check(await db.rpc('adjust_stock', { p_item: i.id, p_qty: value, p_note: 'تسوية/رصيد افتتاحي' }));
    itemsView(d, cat);
  });
  const type = i => h('select', { onchange: async e => {
    check(await db.from('items').update({ category: e.target.value }).eq('id', i.id));
    itemsView(d, cat);
  } }, Object.entries(CATS).map(([value, textContent]) => h('option', { value, textContent, selected: value === i.category })));
  const rows = items.map(i => [i.code, `${+i.on_hand - +i.reserved <= +i.reorder_level ? '⚠ ' : ''}${i.name}`,
    i.on_hand, i.reserved, i.on_hand - i.reserved, i.incoming, type(i), d.id.startsWith('stock') ? adjust(i) : '']);
  const top = header('📊 الأصناف والأرصدة', true);
  const page = h('div', { className: 'wrap' }, h('p', {}, button('رجوع', () => department(d))),
    h('div', { className: 'box' }, form),
    grid(['الكود', 'الصنف', 'الرصيد', 'محجوز', 'المتاح', 'في الطريق', 'النوع', ''], rows));
  [top, page].forEach(el => el.style.setProperty('--c', d.color));
  show(top, page);
}

const departmentBeforeOrders = department;
department = async d => {
  await departmentBeforeOrders(d);
  const page = app.querySelector('.wrap');
  if (!page) return;
  if (VIEWS[d.id]) {
    // الأقسام التي ليست لها بنود لا تعرض النموذج الفارغ
    const orderPage = ['sales', 'purchases'].includes(d.id);
    const { count } = await db.from('fields').select('*', { count: 'exact', head: true }).eq('dept_id', d.id);
    if (orderPage || !count)
      page.querySelectorAll(':scope > .box').forEach(el => {
        if (el.querySelector('h3')?.textContent !== 'إعدادات الإدارة') el.remove();
      });
    if (orderPage)
      page.querySelectorAll(':scope > p > button').forEach(el => { if (el.textContent.includes('لصق بيانات')) el.parentElement.remove(); });
    const section = h('div');
    page.querySelector(':scope > .box') ? page.querySelector(':scope > .box').before(section) : page.append(section);
    await ordersView(d, section);
  }
  const cat = VIEWS[d.id]?.cat;
  if (['stock', 'sales', 'purchases'].includes(d.id) || cat)
    page.prepend(button('📊 الأصناف والأرصدة', () => itemsView(d, cat), 'main'));
};

// المخازن لا تعرض القسمين القديمين
const homeBeforeOrders = home;
home = async () => {
  await homeBeforeOrders();
  depts = depts.filter(d => !['stock_sales', 'stock_purchases'].includes(d.id));
};

// عدد الأوامر المنتظرة على بلاطة القسم
const tileBeforeOrders = deptTile;
deptTile = async d => {
  const tile = await tileBeforeOrders(d);
  const view = VIEWS[d.id];
  if (view) {
    const { data } = await db.from('orders').select('id, order_lines(items(category))').eq('kind', view.kind).eq('status', 'confirmed');
    tile.querySelector('b').textContent = (data || []).filter(o => inCat(o, view.cat)).length;
  }
  return tile;
};
