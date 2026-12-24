// التصنيع: خصم الخامات وإضافة المنتج للمخزن
const MFG = { mfg_finished: 'finished', mfg_raw: 'raw' };
const departmentBeforeMfg = department;
department = async d => {
  await departmentBeforeMfg(d);
  const page = app.querySelector('.wrap');
  if (!MFG[d.id] || !page) return;
  page.querySelectorAll(':scope > .box').forEach(el => el.remove());
  const items = check(await db.rpc('inventory'));
  const log = check(await db.from('productions').select('*, items(name, unit)').eq('dept_id', d.id).order('id', { ascending: false }).limit(30));
  const option = i => h('option', { value: i.id, textContent: `${i.code} - ${i.name} (رصيد ${i.on_hand})` });
  const output = h('select', {}, items.filter(i => i.category === MFG[d.id]).map(option));
  const made = h('input', { type: 'number', min: '0.001', step: 'any', placeholder: 'الكمية المنتجة' });
  const material = h('select', {}, items.filter(i => i.category === 'raw').map(option));
  const used = h('input', { type: 'number', min: '0.001', step: 'any', placeholder: 'الكمية المستهلكة' });
  const inputs = [], list = h('div');
  const paint = () => list.replaceChildren(...inputs.map((m, n) =>
    h('p', {}, `${m.name}: ${m.qty} `, button('✕', () => { inputs.splice(n, 1); paint(); }))));
  const add = () => {
    if (!material.value || !(+used.value > 0)) return alert('اختار الخامة والكمية');
    inputs.push({ item_id: +material.value, qty: +used.value, name: material.selectedOptions[0].textContent });
    used.value = '';
    paint();
  };
  const run = button('🛠️ تنفيذ التصنيع', async () => {
    if (!output.value || !(+made.value > 0) || !inputs.length) return alert('حدد المنتج والكمية والخامات');
    if (!confirm('تأكيد التصنيع؟ الأرصدة ستتغير')) return;
    run.disabled = true;
    const { error } = await db.rpc('produce', { p_dept: d.id, p_item: +output.value, p_qty: +made.value, p_inputs: inputs });
    if (error) { run.disabled = false; return alert(error.message); }
    department(d);
  }, 'main');
  page.append(
    h('div', { className: 'box' }, h('h3', { textContent: 'أمر تصنيع' }),
      h('form', { onsubmit: e => e.preventDefault() }, output, made, material, used, button('➕ إضافة خامة', add)),
      list, run, items.length ? null : h('p', { textContent: 'سجّل الأصناف أولاً من «الأصناف والأرصدة»' })),
    ...log.map(p => h('div', { className: 'box' },
      h('strong', { textContent: `#${p.id} · ${p.items.name}: ${p.qty} ${p.items.unit}` }),
      h('p', { textContent: `${new Date(p.created_at).toLocaleString('ar-EG')} · الخامات: ${p.inputs.map(m => `${m.name.split(' (')[0]} ${m.qty}`).join('، ')}` }))));
};
