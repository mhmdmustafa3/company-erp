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

// تكبير وتصغير الصفحة باللمس
document.querySelector('meta[name=viewport]').content = 'width=device-width, initial-scale=1, minimum-scale=0.5, maximum-scale=5, user-scalable=yes';
document.head.append(h('style', { textContent: `
  html,body{touch-action:pan-x pan-y pinch-zoom}
  .free{overflow:auto;max-height:65vh;background:var(--card)}
  .free table{width:auto} .free th,.free td{border:1px solid var(--line);padding:0;text-align:center}
  .free th{padding:4px 10px;position:sticky;top:0;background:var(--card)}
  .free input{width:100px;border:0;border-radius:0;padding:8px}` }));

// معادلات بسيطة: + - * / () و SUM و AVERAGE
function cellValue(cells, key, seen = new Set()) {
  const raw = String(cells[key] ?? '');
  if (!raw.startsWith('=')) return raw;
  if (seen.has(key)) return '#خطأ';
  seen.add(key);
  const text = raw.slice(1).toUpperCase().replace(/\s/g, '');
  const tokens = text.match(/SUM|AVERAGE|[A-Z]\d+|\d+(\.\d+)?|[()+\-*\/:]/g) || [];
  let i = 0;
  const need = t => { if (tokens[i++] !== t) throw Error(); };
  const num = ref => { const v = cellValue(cells, ref, seen); if (v === '#خطأ') throw Error(); return Number(v) || 0; };
  const factor = () => {
    const t = tokens[i++];
    if (t === '-') return -factor();
    if (t === '(') { const v = expr(); need(')'); return v; }
    if (t === 'SUM' || t === 'AVERAGE') {
      need('('); const a = tokens[i++]; need(':'); const b = tokens[i++]; need(')');
      const cols = [a.charCodeAt(0), b.charCodeAt(0)].sort((x, y) => x - y);
      const rows = [+a.slice(1), Math.min(+b.slice(1), 200)].sort((x, y) => x - y);
      let total = 0, count = 0;
      for (let c = cols[0]; c <= cols[1]; c++)
        for (let r = rows[0]; r <= rows[1]; r++) {
          const ref = String.fromCharCode(c) + r;
          if (cells[ref] != null) { total += num(ref); count++; }
        }
      return t === 'SUM' ? total : total / (count || 1);
    }
    if (/^[A-Z]\d+$/.test(t)) return num(t);
    if (/^\d/.test(t)) return Number(t);
    throw Error();
  };
  const term = () => { let v = factor(); while ('*/'.includes(tokens[i] || ' ')) v = tokens[i++] === '*' ? v * factor() : v / factor(); return v; };
  const expr = () => { let v = term(); while ('+-'.includes(tokens[i] || ' ')) v = tokens[i++] === '+' ? v + term() : v - term(); return v; };
  try {
    if (tokens.join('') !== text) return '#خطأ';
    const v = expr();
    return i === tokens.length && Number.isFinite(v) ? +v.toFixed(4) : '#خطأ';
  } catch { return '#خطأ'; }
  finally { seen.delete(key); }
}

async function freeSheets(d) {
  const list = check(await db.from('sheets').select('id,name').eq('dept_id', d.id).order('created_at'));
  const name = h('input', { placeholder: 'اسم الشيت الجديد', required: true, maxLength: 60 });
  const page = h('div', { className: 'wrap' },
    h('p', {}, button('رجوع', () => department(d))),
    h('div', { className: 'box' }, h('form', { onsubmit: async e => {
      e.preventDefault();
      const row = check(await db.from('sheets').insert({ dept_id: d.id, name: name.value }).select().single());
      openSheet(d, row.id);
    } }, name, h('button', { className: 'main', textContent: '➕ شيت جديد' }))),
    h('div', { className: 'grid' }, list.map(s => button(`📑 ${s.name}`, () => openSheet(d, s.id)))));
  const top = header(`📑 ${d.name}`, true);
  [top, page].forEach(el => el.style.setProperty('--c', d.color));
  show(top, page);
}

async function openSheet(d, id) {
  const s = check(await db.from('sheets').select().eq('id', id).single());
  const letters = Array.from({ length: s.n_cols }, (_, i) => String.fromCharCode(65 + i));
  const inputs = [];
  const refresh = () => inputs.forEach(([key, el]) => { if (el !== document.activeElement) el.value = cellValue(s.cells, key); });
  const cell = key => {
    const el = h('input', {
      ariaLabel: key,
      onfocus: () => el.value = s.cells[key] ?? '',
      onblur: async () => {
        const val = el.value;
        if (val !== (s.cells[key] ?? '')) {
          check(await db.rpc('set_cell', { sid: id, cell: key, val }));
          if (val) s.cells[key] = val; else delete s.cells[key];
        }
        refresh();
      }
    });
    inputs.push([key, el]);
    return el;
  };
  const table = h('table', { dir: 'ltr' },
    h('thead', {}, h('tr', {}, h('th'), letters.map(l => h('th', { textContent: l })))),
    h('tbody', {}, Array.from({ length: s.n_rows }, (_, r) => h('tr', {},
      h('th', { textContent: r + 1 }), letters.map(l => h('td', {}, cell(l + (r + 1))))))));
  const grow = async change => { check(await db.from('sheets').update(change).eq('id', id)); openSheet(d, id); };
  let zoom = 1;
  const scale = step => { zoom = Math.min(2, Math.max(0.5, zoom + step)); table.style.zoom = zoom; };
  const page = h('div', { className: 'wrap' },
    h('p', {}, button('رجوع', () => freeSheets(d)), ' ',
      button('+ صف', () => grow({ n_rows: Math.min(200, s.n_rows + 10) })), ' ',
      button('+ عمود', () => grow({ n_cols: Math.min(26, s.n_cols + 1) })), ' ',
      button('🔍+', () => scale(0.2)), ' ', button('🔍−', () => scale(-0.2)), ' ',
      isAdmin ? button('حذف الشيت', async () => {
        if (!confirm(`حذف ${s.name}؟`)) return;
        check(await db.from('sheets').delete().eq('id', id));
        freeSheets(d);
      }) : null),
    h('div', { className: 'free' }, table));
  const top = header(`📑 ${s.name}`, true);
  [top, page].forEach(el => el.style.setProperty('--c', d.color));
  show(top, page);
  refresh();
}

const beforeSheets = department;
department = async d => {
  await beforeSheets(d);
  app.querySelector('.wrap')?.prepend(h('p', {}, button('📑 الشيتات', () => freeSheets(d), 'main')));
};
