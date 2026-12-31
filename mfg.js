// التصنيع بقائمة مكونات ثابتة (BOM)
const MFG = { mfg_finished: 'finished', mfg_raw: 'raw_mfg' };
const ISSUE = { new: '⏳ منتظر صرف المخزن', done: '✅ اتصرف واتصنع', cancelled: '✖ ملغي' };
const materials = x => x.inputs.map(m => `${m.name.split(' (')[0]} × ${m.qty}`).join('، ');
const round = n => Math.round(n * 1e6) / 1e6;
const chosen = {};
const departmentBeforeMfg = department;
department = async d => {
  await departmentBeforeMfg(d);
  const page = app.querySelector('.wrap');
  if (!MFG[d.id] || !page) return;
  page.querySelectorAll(':scope > .box').forEach(el => el.remove());
  const items = check(await db.rpc('inventory'));
  const boms = check(await db.from('boms').select());
  const log = check(await db.from('material_issues').select('*, items(name, unit)').eq('dept_id', d.id).order('id', { ascending: false }).limit(30));
  const materials_ = items.filter(i => i.category === (d.id === 'mfg_finished' ? 'fin_mat' : 'raw'));
  const output = h('select', { onchange: () => { chosen[d.id] = +output.value; load(); } }, items.filter(i => i.category === MFG[d.id])
    .map(i => h('option', { value: i.id, textContent: `${i.code} - ${i.name} (رصيد ${i.on_hand})`, selected: i.id === chosen[d.id] })));
  const made = h('input', { type: 'number', min: '0.001', step: 'any', placeholder: 'الكمية المطلوب تصنيعها', oninput: () => paint() });
  const find = h('input', { type: 'search', placeholder: '🔍 ابحث عن خامة', oninput: () => paint() });
  const rows = materials_.map(m => {
    const per = h('input', { type: 'number', min: 0, step: 'any', placeholder: '0', style: 'width:90px', oninput: () => paint() });
    const need = h('span');
    return { m, per, need, tr: h('tr', {}, h('td', { textContent: m.name }), h('td', {}, per), h('td', {}, need), h('td', { textContent: m.on_hand })) };
  });
  const paint = () => rows.forEach(r => {
    const need = round((+r.per.value || 0) * (+made.value || 0));
    r.need.textContent = +r.per.value ? `${need > r.m.on_hand ? '❌' : '✅'} ${need}` : '';
    r.tr.hidden = !!find.value && !r.m.name.includes(find.value) && !r.m.code.includes(find.value);
  });
  const load = () => {
    rows.forEach(r => r.per.value = boms.find(b => b.product_id === +output.value && b.material_id === r.m.id)?.qty ?? '');
    paint();
  };
  const save = async () => {
    const product_id = +output.value;
    if (!product_id) return alert('اختار المنتج');
    const keep = rows.filter(r => +r.per.value > 0).map(r => ({ product_id, material_id: r.m.id, qty: +r.per.value }));
    const drop = boms.filter(b => b.product_id === product_id && !keep.some(k => k.material_id === b.material_id)).map(b => b.material_id);
    if (keep.length) check(await db.from('boms').upsert(keep));
    if (drop.length) check(await db.from('boms').delete().eq('product_id', product_id).in('material_id', drop));
    alert('تم حفظ المكونات');
    chosen[d.id] = product_id;
    department(d);
  };
  const run = button('🛠️ تنفيذ التصنيع', async () => {
    const qty = +made.value;
    const inputs = rows.filter(r => +r.per.value > 0).map(r => ({ item_id: r.m.id, qty: round(+r.per.value * qty), name: r.m.name }));
    if (!output.value || !(qty > 0) || !inputs.length) return alert('اختار المنتج والكمية واكتب المكونات');
    if (!confirm(`تصنيع ${qty}؟\n${inputs.map(i => `${i.name}: ${i.qty}`).join('\n')}`)) return;
    run.disabled = true;
    const { error } = await db.rpc('produce', { p_dept: d.id, p_item: +output.value, p_qty: qty, p_inputs: inputs });
    if (error) { run.disabled = false; return alert(error.message); }
    alert('اتبعت إذن صرف للمخزن');
    department(d);
  }, 'main');
  page.append(
    h('div', { className: 'box' }, h('h3', { textContent: '١. المنتج والكمية' }), h('form', { onsubmit: e => e.preventDefault() }, output, made)),
    h('div', { className: 'box' }, h('h3', { textContent: '٢. المكونات (للوحدة الواحدة)' }), find,
      h('div', { className: 'scroll' }, h('table', { className: 'bom' },
        h('thead', {}, h('tr', {}, ['الخامة', 'للوحدة', 'المطلوب', 'الرصيد'].map(t => h('th', { textContent: t })))),
        h('tbody', {}, rows.map(r => r.tr)))),
      h('p', {}, button('💾 حفظ المكونات', save), ' ', run)),
    h('h3', { textContent: 'سجل أوامر التصنيع' }),
    grid(['رقم', 'المنتج', 'الكمية', 'الخامات', 'التاريخ', 'الحالة'], log.map(x =>
      [x.id, x.items.name, `${x.qty} ${x.items.unit}`, materials(x), new Date(x.created_at).toLocaleDateString('ar-EG'), ISSUE[x.status]])));
  load();
};
