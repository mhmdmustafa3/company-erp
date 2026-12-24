// لصق ذكي: كل سطر صف، وكل جزء بين | أو Tab في خانته
const toRows = text => text.split('\n').map(l => l.trim())
  .filter(l => l && !l.startsWith('```') && !/^[-|:\s]+$/.test(l))
  .map(l => l.replace(/^\||\|$/g, '').replace(/^\s*(\d+[.)]\s+|[-*•]\s+)/, '')
    .split(/\t|\|/).map(v => v.replace(/\*\*/g, '').trim()));
const latin = v => v.replace(/[٠-٩]/g, n => '٠١٢٣٤٥٦٧٨٩'.indexOf(n)).replace('٫', '.');

// في الشيت: اللصق داخل أي خانة يوزّع البيانات بداية منها
const sheetBeforePaste = openSheet;
openSheet = async (d, id, focusKey) => {
  await sheetBeforePaste(d, id, focusKey);
  app.querySelector('.free table')?.addEventListener('paste', async e => {
    const text = e.clipboardData.getData('text');
    const start = e.target.ariaLabel;
    if (!start || !/[\n\t|]/.test(text.trim())) return;
    e.preventDefault();
    const rows = toRows(text);
    if (!rows.length) return;
    const s = check(await db.from('sheets').select().eq('id', id).single());
    const col = start.charCodeAt(0), row = +start.slice(1);
    const lastRow = row + rows.length - 1;
    const lastCol = col - 65 + Math.max(...rows.map(r => r.length));
    if (lastRow > 200 || lastCol > 26) return alert('البيانات أكبر من حجم الشيت');
    rows.forEach((line, r) => line.forEach((v, c) => {
      if (v) s.cells[String.fromCharCode(col + c) + (row + r)] = v.replace(/^=+/, '');
    }));
    check(await db.from('sheets').update({ cells: s.cells, n_rows: Math.max(s.n_rows, lastRow), n_cols: Math.max(s.n_cols, lastCol) }).eq('id', id));
    openSheet(d, id);
  });
};

// في الأقسام والأذونات: كل سطر ملصوق يصبح سجلاً، وكل عمود في بنده
const departmentBeforePaste = department;
department = async d => {
  await departmentBeforePaste(d);
  const page = app.querySelector('.wrap');
  const fields = check(await db.from('fields').select().eq('dept_id', d.id).order('created_at'));
  if (!page || !fields.length) return;
  const labels = fields.map(f => f.label);
  const prompt = `اقرأ الورقة في الصورة واكتب بياناتها فقط، كل صنف في سطر، بهذا الترتيب مع الفصل بعلامة | : ${labels.join(' | ')}. التاريخ بصيغة 2026-12-31. اترك الخانة فارغة لو غير موجودة، واكتب ؟ لو غير واضحة. بدون عنوان أو شرح.`;
  const area = h('textarea', { rows: 6, style: 'width:100%', placeholder: `الصق هنا\n${labels.join(' | ')}` });
  const add = async () => {
    let rows = toRows(area.value);
    let order = fields;
    // لو أول سطر هو أسماء البنود، نرتب حسبه
    if (rows[0]?.every(v => labels.includes(v))) order = rows.shift().map(v => fields[labels.indexOf(v)]);
    const records = rows.map((line, i) => ({
      dept_id: d.id,
      created_at: new Date(Date.now() + i).toISOString(),
      data: Object.fromEntries(order.map((f, c) => [f.id, f.type === 'text' || f.type === 'url' ? line[c] : latin(line[c] || '')])
        .filter(([, v]) => v))
    })).filter(r => Object.keys(r.data).length);
    if (!records.length || !confirm(`إضافة ${records.length} سطر؟`)) return;
    check(await db.from('records').insert(records));
    department(d);
  };
  const box = h('div', { className: 'box', hidden: true },
    button('📋 نسخ طلب القراءة للمساعد', () => navigator.clipboard.writeText(prompt)),
    h('p', {}, h('a', { href: 'https://chatgpt.com', target: '_blank', rel: 'noopener', textContent: 'فتح ChatGPT' }), ' · ',
      h('a', { href: 'https://claude.ai/new', target: '_blank', rel: 'noopener', textContent: 'فتح Claude' })),
    area, button('✅ إضافة للقسم', add, 'main'));
  page.prepend(h('p', {}, button('📥 لصق بيانات من صورة', () => box.hidden = !box.hidden, 'main')), box);
};
