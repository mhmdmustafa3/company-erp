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
      h('thead', {}, h('tr', {}, fields.map(f => h('th', { textContent: f.label })), h('th', { textContent: 'صورة' }))),
      body, h('tfoot', {}, totals))));
  const top = header(`📊 ${d.name}`, true);
  [top, page].forEach(el => el.style.setProperty('--c', d.color));
  show(top, page);
}

const openWithChat = department;
department = async d => {
  await openWithChat(d);
  // يظهر في كل الأقسام: قسم له بنود يعرض سجلاته كشيت، وغيره يفتح شيتات فاضية
  app.querySelector('.wrap')?.prepend(h('p', {}, button('📊 شيت Excel', async () => {
    const { count } = await db.from('fields').select('*', { count: 'exact', head: true }).eq('dept_id', d.id);
    count && !['sales', 'purchases'].includes(d.id) ? sheet(d) : freeSheets(d);
  }, 'main')));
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

async function openSheet(d, id, focusKey) {
  const s = check(await db.from('sheets').select().eq('id', id).single());
  const letters = Array.from({ length: s.n_cols }, (_, i) => String.fromCharCode(65 + i));
  const inputs = [];
  const meta = k => JSON.parse(s.cells['_' + k] || '{}');
  const styles = meta('styles'), merges = meta('merges'), widths = meta('cols'), heights = meta('rows');
  const area = (key, m) => Array.from({ length: m.r }, (_, r) => Array.from({ length: m.c },
    (_, c) => String.fromCharCode(key.charCodeAt(0) + c) + (+key.slice(1) + r))).flat();
  const hidden = new Set(Object.entries(merges).flatMap(([k, m]) => area(k, m).slice(1)));
  let picked, pending;
  const refresh = () => inputs.forEach(([key, el]) => { if (el.readOnly) el.value = cellValue(s.cells, key); });
  const cell = key => {
    const el = h('input', {
      ariaLabel: key, readOnly: true,
      onclick: () => {
        if (!el.readOnly) return;
        if (el.dataset.selected) {
          el.readOnly = false;
          el.value = s.cells[key] ?? '';
          el.blur();
          el.focus();
          return;
        }
        inputs.forEach(([, other]) => { delete other.dataset.selected; other.parentElement.classList.remove('selected-cell'); });
        el.dataset.selected = '1';
        el.parentElement.classList.add('selected-cell');
        picked = key;
        bar.classList.add('active');
      },
      onblur: () => {
        if (el.readOnly) return;
        const val = el.value;
        // تأخير بسيط: فتح الكيبورد يعمل blur ثم focus
        setTimeout(() => {
          if (document.activeElement === el) return;
          el.readOnly = true;
          pending = (async () => {
            if (val !== (s.cells[key] ?? '')) {
              check(await db.rpc('set_cell', { sid: id, cell: key, val }));
              if (val) s.cells[key] = val; else delete s.cells[key];
            }
            refresh();
          })();
        });
      }
    });
    inputs.push([key, el]);
    el.style.width = `${widths[key[0]] || 100}px`;
    el.style.height = `${heights[key.slice(1)] || 40}px`;
    inputs.push([key, el]);
    return el;
  };
  const table = h('table', { dir: 'ltr' },
    h('thead', {}, h('tr', {}, h('th'), letters.map(l => h('th', { textContent: l })))),
    h('tbody', {}, Array.from({ length: s.n_rows }, (_, r) => h('tr', {},
      h('th', { textContent: r + 1 }), letters.filter(l => !hidden.has(l + (r + 1))).map(l => {
        const key = l + (r + 1);
        const td = h('td', { colSpan: merges[key]?.c || 1, rowSpan: merges[key]?.r || 1 }, cell(key));
        Object.assign(td.style, { background: styles[key]?.bg || '', color: styles[key]?.fg || '' });
        return td;
      })))));
  const save = async (name, value) => {
    await new Promise(done => setTimeout(done, 50));
    await pending;
    check(await db.rpc('set_cell', { sid: id, cell: '_' + name, val: JSON.stringify(value) }));
    openSheet(d, id, picked);
  };
  const paintCell = prop => h('input', { type: 'color', onchange: e => {
    styles[picked] = { ...styles[picked], [prop]: e.target.value };
    save('styles', styles);
  } });
  const merge = (dc, dr) => {
    const old = merges[picked] || { c: 1, r: 1 };
    const next = { c: old.c + dc, r: old.r + dr };
    const cells = area(picked, next), mine = area(picked, old);
    const bad = picked.charCodeAt(0) - 64 + next.c - 1 > s.n_cols || +picked.slice(1) + next.r - 1 > s.n_rows
      || cells.some(k => !mine.includes(k) && (hidden.has(k) || merges[k]));
    if (bad) return alert('لا يمكن الدمج هنا');
    merges[picked] = next;
    save('merges', merges);
  };
  const resize = (map, name, key, base, step) => { map[key] = Math.max(40, (map[key] || base) + step); save(name, map); };
  const bar = h('div', { className: 'cell-toolbar' },
    h('label', {}, 'خلفية', paintCell('bg')), h('label', {}, 'خط', paintCell('fg')),
    button('دمج ↔', () => merge(1, 0)), button('دمج ↕', () => merge(0, 1)),
    button('فك الدمج', () => { delete merges[picked]; save('merges', merges); }),
    button('توسيع +', () => resize(widths, 'cols', picked[0], 100, 30)),
    button('تضييق −', () => resize(widths, 'cols', picked[0], 100, -30)),
    button('تطويل +', () => resize(heights, 'rows', picked.slice(1), 40, 20)),
    button('✕', () => bar.classList.remove('active')));
  const rtl = meta('dir') === 'rtl';
  table.dir = rtl ? 'rtl' : 'ltr';
  const grow = async change => { await pending; check(await db.from('sheets').update(change).eq('id', id)); openSheet(d, id); };
  let zoom = 1;
  const scale = step => { zoom = Math.min(2, Math.max(0.5, zoom + step)); table.style.zoom = zoom; };
  const exportSheet = () => {
    const csv = Array.from({ length: s.n_rows }, (_, r) => letters.map(l =>
      `"${String(cellValue(s.cells, l + (r + 1))).replace(/^[=+@]/, "'$&").replaceAll('"', '""')}"`).join(',')).join('\r\n');
    h('a', { href: URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })), download: `${s.name}.csv` }).click();
  };
  // لصق جدول (من المساعد الذكي أو Excel) بعد آخر سطر مكتوب
  const pasted = h('textarea', { rows: 6, placeholder: 'الصق الجدول هنا وراجعه', style: 'width:100%' });
  const addRows = async () => {
    const lines = pasted.value.split('\n').map(l => l.trim().replace(/^\||\|$/g, ''))
      .filter(l => l && !/^[-|:\s]+$/.test(l)).map(l => l.split(/\t|\|/).map(v => v.trim()));
    if (!lines.length) return;
    await pending;
    const fresh = check(await db.from('sheets').select('cells').eq('id', id).single()).cells;
    const start = Math.max(0, ...Object.keys(fresh).filter(k => /^[A-Z]\d+$/.test(k)).map(k => +k.slice(1)));
    const width = Math.max(...lines.map(l => l.length));
    if (start + lines.length > 200 || width > 26) return alert('الجدول أكبر من حجم الشيت (200 صف و26 عمود)');
    lines.forEach((line, r) => line.forEach((v, c) => {
      // المعادلات لا تُنفَّذ من النص الملصوق
      if (v) fresh[String.fromCharCode(65 + c) + (start + r + 1)] = v.replace(/^=+/, '');
    }));
    await grow({ cells: fresh, n_rows: Math.max(s.n_rows, start + lines.length), n_cols: Math.max(s.n_cols, width) });
  };
  const settings = h('div', { className: 'box', hidden: true }, h('div', { className: 'grid' },
    button(rtl ? 'اتجاه: من اليمين ⇄' : 'اتجاه: من الشمال ⇄', () => save('dir', rtl ? 'ltr' : 'rtl')),
    button('+ 10 صفوف', () => grow({ n_rows: Math.min(200, s.n_rows + 10) })),
    button('+ عمود', () => grow({ n_cols: Math.min(26, s.n_cols + 1) })),
    button('🔍 تكبير', () => scale(0.2)), button('🔍 تصغير', () => scale(-0.2)),
    button('✏ تغيير الاسم', () => { const n = prompt('اسم الشيت', s.name)?.trim(); if (n) grow({ name: n.slice(0, 60) }); }),
    button('⬇ تصدير Excel', exportSheet),
    button('🤖 المساعد الذكي', () => aiHelper(() => openSheet(d, id))),
    isAdmin ? button('🗑 حذف الشيت', async () => {
      if (!confirm(`حذف ${s.name}؟`)) return;
      check(await db.from('sheets').delete().eq('id', id));
      freeSheets(d);
    }) : null),
    h('h3', { textContent: '📥 لصق جدول' }), pasted, button('إضافة للشيت', addRows, 'main'));
  const gear = button('', () => { settings.hidden = !settings.hidden; if (!settings.hidden) settings.scrollIntoView(); }, 'main fab');
  gear.ariaLabel = 'إعدادات الشيت';
  gear.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>';
  const robot = button('🤖', () => aiHelper(() => openSheet(d, id)), 'main fab fab2');
  robot.ariaLabel = 'المساعد الذكي';
  const page = h('div', { className: 'wrap' },
    h('p', {}, button('رجوع', () => freeSheets(d))), settings, h('div', { className: 'free' }, table), bar, gear, robot);
  const top = header(`📑 ${s.name}`, true);
  [top, page].forEach(el => el.style.setProperty('--c', d.color));
  show(top, page);
  refresh();
  inputs.find(([key]) => key === focusKey)?.[1].click();
}

const beforeSheets = department;
department = async d => {
  await beforeSheets(d);
  app.querySelector('.wrap')?.prepend(h('p', {}, button('📑 شيتات فاضية', () => freeSheets(d), 'main')));
};

// الخلية تكبر تلقائياً حسب طول الكتابة
const ruler = document.createElement('canvas').getContext('2d');
function fitCell(el) {
  if (!el.matches?.('.sheet td input, .free td input')) return;
  el.dataset.base ||= parseFloat(el.style.width) || 110;
  const style = getComputedStyle(el);
  ruler.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  el.style.width = `${Math.max(+el.dataset.base, Math.ceil(ruler.measureText(el.value).width) + 36)}px`;
}
const fitAll = () => app.querySelectorAll('.sheet td input, .free td input').forEach(fitCell);
['input', 'focusin', 'focusout'].forEach(type => app.addEventListener(type, e => setTimeout(() => fitCell(e.target))));
new MutationObserver(() => setTimeout(fitAll)).observe(app, { childList: true });
