// المبيعات والمشتريات والمخزون
const KINDS = {
  sale: { title: 'أمر بيع', partner: 'اسم العميل', done: '🚚 تم التجهيز والصرف' },
  purchase: { title: 'أمر شراء', partner: 'اسم المورد', done: '📥 تم الاستلام' }
};
const SCREENS = { sales: 'sale', purchases: 'purchase', stock_sales: 'sale', stock_purchases: 'purchase' };
const STATUS = { confirmed: '⏳ منتظر المخازن', done: '✅ تم', cancelled: '✖ ملغي' };
const stockItems = async () => check(await db.rpc('inventory'));

async function ordersView(d, page) {
  const kind = SCREENS[d.id], k = KINDS[kind], warehouse = d.parent === 'stock';
  const items = await stockItems();
  const orders = check(await db.from('orders').select('*, order_lines(qty, price, items(code, name, unit))')
    .eq('kind', kind).order('id', { ascending: false }).limit(50));

  if (!warehouse) {
    const lines = [];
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
      lines.push({ item_id: +item.value, name: item.selectedOptions[0].textContent, qty: +qty.value, price: +price.value || 0 });
      qty.value = price.value = '';
      paint();
    };
    const submit = button('اعتماد وإرسال للمخازن', async () => {
      if (!partner.value.trim() || !lines.length) return alert(`اكتب ${k.partner} وضيف صنف على الأقل`);
      submit.disabled = true;
      const { error } = await db.rpc('create_order', { p_kind: kind, p_partner: partner.value, p_note: note.value, p_lines: lines });
      if (error) { submit.disabled = false; return alert(error.message); }
      department(d);
    }, 'main');
    page.append(h('div', { className: 'box' }, h('h3', { textContent: `${k.title} جديد` }),
      h('form', { onsubmit: e => e.preventDefault() }, partner, note, item, qty, price, button('➕ إضافة الصنف', addLine)),
      list, h('p', {}, submit), items.length ? null : h('p', { textContent: 'سجّل الأصناف أولاً من «الأصناف والأرصدة»' })));
  }

  page.append(...orders.map(o => {
    const act = async (fn, question) => {
      if (!confirm(question)) return;
      check(await db.rpc(fn, { p_id: o.id }));
      department(d);
    };
    return h('div', { className: 'box' },
      h('h3', { textContent: `${k.title} #${o.id} · ${o.partner}` }),
      h('p', { textContent: `${STATUS[o.status]} · ${new Date(o.created_at).toLocaleString('ar-EG')} ${o.note || ''}` }),
      o.order_lines.map(l => h('p', { textContent: `${l.items.code} - ${l.items.name}: ${l.qty} ${l.items.unit}${warehouse ? '' : ` × ${l.price}`}` })),
      o.status !== 'confirmed' ? null : warehouse
        ? button(k.done, () => act('complete_order', `تأكيد ${k.title} #${o.id}؟ الرصيد هيتغير`), 'main')
        : button('إلغاء الأمر', () => act('cancel_order', 'إلغاء الأمر؟')));
  }));
  if (!orders.length) page.append(h('p', { textContent: 'لا توجد أوامر بعد' }));
}

async function itemsView(d) {
  const items = await stockItems();
  const code = h('input', { placeholder: 'كود الصنف', required: true });
  const name = h('input', { placeholder: 'اسم الصنف', required: true });
  const unit = h('input', { placeholder: 'الوحدة', value: 'قطعة', required: true });
  const min = h('input', { type: 'number', min: '0', step: 'any', placeholder: 'حد إعادة الطلب' });
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    check(await db.from('items').insert({ code: code.value.trim(), name: name.value.trim(), unit: unit.value, reorder_level: +min.value || 0 }));
    itemsView(d);
  } }, code, name, unit, min, h('button', { className: 'main', textContent: 'إضافة صنف' }));
  const adjust = i => button('تسوية', async () => {
    const value = Number(prompt(`الكمية المضافة لـ ${i.name} (سالب للخصم)`));
    if (!value) return;
    check(await db.rpc('adjust_stock', { p_item: i.id, p_qty: value, p_note: 'تسوية/رصيد افتتاحي' }));
    itemsView(d);
  });
  const rows = items.map(i => [i.code, `${+i.on_hand - +i.reserved <= +i.reorder_level ? '⚠ ' : ''}${i.name}`,
    i.on_hand, i.reserved, i.on_hand - i.reserved, i.incoming, d.id === 'stock' ? adjust(i) : '']);
  const top = header('📊 الأصناف والأرصدة', true);
  const page = h('div', { className: 'wrap' }, h('p', {}, button('رجوع', () => department(d))),
    h('div', { className: 'box' }, form),
    grid(['الكود', 'الصنف', 'الرصيد', 'محجوز', 'المتاح', 'في الطريق', ''], rows));
  [top, page].forEach(el => el.style.setProperty('--c', d.color));
  show(top, page);
}

const departmentBeforeOrders = department;
department = async d => {
  await departmentBeforeOrders(d);
  const page = app.querySelector('.wrap');
  if (!page || !(SCREENS[d.id] || d.id === 'stock')) return;
  if (SCREENS[d.id]) {
    page.querySelectorAll(':scope > .box').forEach(el => el.remove());
    await ordersView(d, page);
  }
  if (d.id === 'stock' || d.id === 'purchases' || d.id === 'sales')
    page.prepend(button('📊 الأصناف والأرصدة', () => itemsView(d), 'main'));
};

// عدد الأوامر المنتظرة على بلاطة القسم
const tileBeforeOrders = deptTile;
deptTile = async d => {
  const tile = await tileBeforeOrders(d);
  if (SCREENS[d.id]) {
    const { count } = await db.from('orders').select('*', { count: 'exact', head: true }).eq('kind', SCREENS[d.id]).eq('status', 'confirmed');
    tile.querySelector('b').textContent = count ?? 0;
  }
  return tile;
};
