// لكل جدول: حفظه كصورة، ومسح سجله (للإدارة). وتغيير باسورد الأدمن
function tableImage(table, title) {
  const read = cell => cell.querySelector('input,select')
    ? [...cell.querySelectorAll('input,select')].map(el => el.selectedOptions?.[0]?.textContent ?? el.value).join(' ')
    : [...cell.childNodes].filter(n => n.nodeName !== 'BUTTON').map(n => n.textContent.trim()).filter(Boolean).join('، ');
  let rows = [...table.rows].filter(r => !r.hidden).map(r => [...r.cells].map(read));
  const used = rows[0].map((_, c) => rows.slice(1).some(r => r[c]));
  rows = rows.map(r => r.filter((_, c) => used[c] ?? true));
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'), font = '22px Cairo, Tahoma';
  ctx.font = font;
  const widths = rows[0].map((_, c) => Math.min(420, Math.max(...rows.map(r => ctx.measureText(r[c] || '').width)) + 28));
  canvas.width = widths.reduce((a, b) => a + b, 20);
  canvas.height = rows.length * 46 + 80;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#111';
  ctx.font = `bold ${font}`;
  ctx.fillText(`${title} · ${new Date().toLocaleDateString('ar-EG')}`, canvas.width - 14, 40);
  rows.forEach((row, n) => {
    let x = canvas.width - 10;
    const y = 60 + n * 46;
    row.forEach((text, c) => {
      ctx.strokeStyle = '#999';
      ctx.strokeRect(x - widths[c], y, widths[c], 46);
      ctx.font = n ? font : `bold ${font}`;
      ctx.fillStyle = '#111';
      ctx.fillText(text || '', x - 12, y + 31, widths[c] - 20);
      x -= widths[c];
    });
  });
  canvas.toBlob(blob => h('a', { href: URL.createObjectURL(blob), download: `${title}.png` }).click());
}

// السجلات التي يمكن مسحها بدون التأثير على الأرصدة
function logKey(table, title) {
  const heads = [...table.querySelectorAll('thead th')].map(th => th.textContent);
  const has = (...names) => names.every(n => heads.includes(n));
  if (has('المستلم', 'صورة')) return 'shipments';
  if (has('الخامات', 'الحالة')) return 'issues';
  if (has('المقبول')) return 'inspections';
  if (has('المبلغ', 'النوع')) return 'expenses';
  if (has('الأصناف', 'الإجمالي')) return title.includes('المبيعات') ? 'sales' : 'purchases';
  if (title.includes('الإنتاج') && has('المنتج', 'الحالة')) return heads.length > 5 ? 'productions' : 'requests';
  return null;
}

new MutationObserver(() => {
  if (!user) return;
  app.querySelectorAll('.wrap table:not(.tooled):not(.bom):not(.pay)').forEach(table => {
    if (!table.tHead) return;
    table.classList.add('tooled');
    const title = app.querySelector('header strong')?.textContent.replace(/^\S+ /, '') || 'جدول';
    const key = logKey(table, title);
    (table.closest('.box') || table).before(h('p', {},
      button('📸 حفظ صورة', () => tableImage(table, title)), ' ',
      isAdmin && key ? button('🗑 مسح السجل', async () => {
        if (!confirm('مسح السطور المنتهية من هذا السجل؟ لا يمكن التراجع، والأرصدة لن تتغير')) return;
        check(await db.rpc('clear_log', { p_kind: key }));
        app.querySelector('header .refresh')?.click();
      }) : null));
  });
}).observe(app, { childList: true, subtree: true });

const staffBeforePassword = staff;
staff = async created => {
  await staffBeforePassword(created);
  const pass = h('input', { type: 'password', placeholder: 'باسورد جديد لحسابك', minLength: 6, required: true });
  app.querySelector('.wrap')?.append(h('div', { className: 'box' }, h('h3', { textContent: 'تغيير باسورد حسابي' }),
    h('form', { onsubmit: async e => {
      e.preventDefault();
      check(await db.auth.updateUser({ password: pass.value }));
      e.target.reset();
      alert('تم تغيير الباسورد');
    } }, pass, h('button', { textContent: 'حفظ' }))));
};
