// التصنيع بقائمة مكونات ثابتة (BOM)
const MFG = { mfg_finished: 'finished', mfg_raw: 'raw_mfg' };
const ISSUE = { new: '⏳ منتظر صرف المخزن', done: '✅ تم الصرف والتصنيع', cancelled: '✖ ملغي' };
const materials = x => x.inputs.map(m => `${m.name.split(' (')[0]} × ${m.qty}`).join('، ');
const round = n => Math.round(n * 1e6) / 1e6;
const departmentBeforeMfg = department;
department = async d => {
  await departmentBeforeMfg(d);
  const page = app.querySelector('.wrap');
  if (!MFG[d.id] || !page) return;
  page.querySelectorAll(':scope > .box').forEach(el => el.remove());
  const items = check(await db.rpc('inventory'));
  const boms = check(await db.from('boms').select());
  const log = check(await db.from('material_issues').select('*, items(name, unit)').eq('dept_id', d.id).order('id', { ascending: false }).limit(30));
  const byId = id => items.find(i => i.id === id);
  const option = i => h('option', { value: i.id, textContent: `${i.code} - ${i.name} (رصيد ${i.on_hand})` });
  const output = h('select', {}, items.filter(i => i.category === MFG[d.id]).map(option));
  const made = h('input', { type: 'number', min: '0.001', step: 'any', placeholder: 'الكمية المطلوب تصنيعها' });
  const material = h('select', {}, items.filter(i => i.category === (d.id === 'mfg_finished' ? 'fin_mat' : 'raw')).map(option));
  const per = h('input', { type: 'number', min: '0.000001', step: 'any', placeholder: 'الكمية للوحدة الواحدة' });
  const list = h('div');
  const recipe = () => boms.filter(b => b.product_id === +output.value);

  const paint = () => {
    const rows = recipe().map(b => {
      const m = byId(b.material_id), need = round(b.qty * (+made.value || 0));
      return h('p', {}, `${need > m.on_hand ? '❌' : '✅'} ${m.name}: ${b.qty} للوحدة، المطلوب ${need} من ${m.on_hand} `,
        button('✕', async () => {
          if (!confirm(`حذف ${m.name} من المكونات؟`)) return;
          check(await db.from('boms').delete().eq('product_id', b.product_id).eq('material_id', b.material_id));
          boms.splice(boms.indexOf(b), 1);
          paint();
        }));
    });
    list.replaceChildren(...(rows.length ? rows : [h('p', { textContent: 'لا توجد مكونات مسجلة لهذا المنتج' })]));
  };
  output.onchange = made.oninput = paint;

  const save = async () => {
    const row = { product_id: +output.value, material_id: +material.value, qty: +per.value };
    if (!row.product_id || !row.material_id || !(row.qty > 0)) return alert('اختار المنتج والخامة والكمية');
    if (row.product_id === row.material_id) return alert('المنتج لا يكون خامة لنفسه');
    check(await db.from('boms').upsert(row));
    const old = boms.find(b => b.product_id === row.product_id && b.material_id === row.material_id);
    old ? old.qty = row.qty : boms.push(row);
    per.value = '';
    paint();
  };

  const run = button('🛠️ تنفيذ التصنيع', async () => {
    const qty = +made.value;
    const inputs = recipe().map(b => ({ item_id: b.material_id, qty: round(b.qty * qty), name: byId(b.material_id).name }));
    if (!output.value || !(qty > 0) || !inputs.length) return alert('اختار المنتج والكمية، وسجّل مكوناته');
    if (!confirm(`تصنيع ${qty} وخصم الخامات؟`)) return;
    run.disabled = true;
    const { error } = await db.rpc('produce', { p_dept: d.id, p_item: +output.value, p_qty: qty, p_inputs: inputs });
    if (error) { run.disabled = false; return alert(error.message); }
    alert('اتبعت إذن صرف للمخزن، والمنتج يتضاف بعد تأكيد الصرف');
    department(d);
  }, 'main');

  page.append(
    h('div', { className: 'box' }, h('h3', { textContent: 'أمر تصنيع' }),
      h('form', { onsubmit: e => e.preventDefault() }, output, made), list, run),
    h('div', { className: 'box' }, h('h3', { textContent: 'مكونات المنتج المختار' }),
      h('form', { onsubmit: e => e.preventDefault() }, material, per, button('💾 حفظ المكوّن', save))),
    h('h3', { textContent: 'سجل أوامر التصنيع' }),
    grid(['رقم', 'المنتج', 'الكمية', 'الخامات', 'التاريخ', 'الحالة'], log.map(x =>
      [x.id, x.items.name, `${x.qty} ${x.items.unit}`, materials(x), new Date(x.created_at).toLocaleDateString('ar-EG'), ISSUE[x.status]])));
  paint();
};
