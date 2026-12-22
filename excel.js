// عرض الشيت للمخازن: تعديل مباشر، إجماليات، صور الأذونات، وتصدير Excel
document.head.append(h('style', { textContent: `
  .sheet td{border:1px solid var(--line);padding:2px}
  .sheet td input{border:0;border-radius:0;min-width:110px;width:100%}
  .sheet tfoot td{font-weight:800;padding:8px}` }));

// تصغير الصورة قبل الرفع
async function shrink(file) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const canvas = h('canvas', { width: img.width * scale, height: img.height * scale });
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.8));
}

async function sheet(d) {
  const fields = check(await db.from('fields').select().eq('dept_id', d.id).order('created_at'));
  const rows = check(await db.from('records').select().eq('dept_id', d.id).order('created_at').limit(1000));
  const patch = async (row, change) => {
    check(await db.rpc('patch_record', { rid: row.id, patch: change }));
    Object.assign(row.data, change);
  };

  const totals = h('tr');
  const sum = () => totals.replaceChildren(...fields.map((f, i) => h('td', {
    textContent: f.type === 'number'
      ? `الإجمالي: ${+rows.reduce((t, r) => t + Number(r.data[f.id] || 0), 0).toFixed(3)}`
      : i === 0 ? `عدد السطور: ${rows.length}` : ''
  })));

  const photoCell = row => {
    const picker = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
      if (!picker.files[0]) return;
      const path = `${d.id}/${crypto.randomUUID()}.jpg`;
      check(await db.storage.from('docs').upload(path, await shrink(picker.files[0]), { contentType: 'image/jpeg' }));
      await patch(row, { _photo: path });
      sheet(d);
    } });
    const view = row.data._photo ? button('🖼 عرض', async () => {
      const signed = check(await db.storage.from('docs').createSignedUrl(row.data._photo, 600));
      show(header('صورة الإذن', true), h('div', { className: 'wrap' },
        button('رجوع للشيت', () => sheet(d)),
        h('img', { src: signed.signedUrl, style: 'width:100%;margin-top:12px' })));
    }) : null;
    return h('td', {}, button('📷', () => picker.click()), view, picker);
  };

  const body = h('tbody', {}, rows.map(row => h('tr', {},
    fields.map(f => h('td', {}, h('input', {
      type: f.type, value: row.data[f.id] ?? '', step: 'any',
      onchange: async e => { await patch(row, { [f.id]: e.target.value }); sum(); }
    }))), photoCell(row))));

  const exportCsv = () => {
    const clean = v => {
      let s = String(v ?? '');
      if (/^[=+\-@]/.test(s) && isNaN(s)) s = `'${s}`;
      return `"${s.replaceAll('"', '""')}"`;
    };
    const lines = [fields.map(f => f.label), ...rows.map(r => fields.map(f => r.data[f.id]))];
    const blob = new Blob(['\ufeff' + lines.map(l => l.map(clean).join(',')).join('\r\n')], { type: 'text/csv' });
    h('a', { href: URL.createObjectURL(blob), download: `${d.name}.csv` }).click();
  };

  sum();
  const page = h('div', { className: 'wrap' },
    h('p', {}, button('رجوع', () => department(d)), ' ',
      button('➕ سطر جديد', async () => {
        check(await db.from('records').insert({ dept_id: d.id, data: {} }));
        sheet(d);
      }, 'main'), ' ', button('⬇ تصدير Excel', exportCsv)),
    h('div', { className: 'box scroll' }, h('table', { className: 'sheet' },
      h('thead', {}, h('tr', {}, fields.map(f => h('th', { textContent: f.label })), h('th', { textContent: 'صورة الإذن' }))),
      body, h('tfoot', {}, totals))));
  const top = header(`📊 ${d.name}`, true);
  [top, page].forEach(el => el.style.setProperty('--c', d.color));
  show(top, page);
}

const openWithChat = department;
department = async d => {
  await openWithChat(d);
  if (d.id === 'stock' || d.parent === 'stock')
    app.querySelector('.wrap')?.prepend(h('p', {}, button('📊 شيت Excel وصور الأذونات', () => sheet(d), 'main')));
};
