// الفحص (المخزن) ↔ الجودة، والمكالمات، وتسريع التحميل
const QC = { sent: '⏳ عند الجودة', checked: '📩 اتفحص، منتظر استلام المخزن', returned: '✅ رجع للرصيد' };
const qcList = async () => check(await db.from('inspections').select().order('id', { ascending: false }).limit(100));
const qcHeads = ['رقم', 'المنتج', 'المرسل', 'المقبول', 'المرفوض', 'ملاحظة', 'الحالة', ''];
const qcRow = (x, action) => [x.id, x.name, x.qty, x.passed ?? '—', x.passed == null ? '—' : +(x.qty - x.passed).toFixed(3), x.note || '', QC[x.status], action || ''];

async function inspections(d) {
  const items = (await stockItems()).filter(i => i.category === 'finished');
  const list = await qcList();
  const item = h('select', {}, items.map(i => h('option', { value: i.id, textContent: `${i.code} - ${i.name} (رصيد ${i.on_hand})` })));
  const qty = h('input', { type: 'number', min: '0.001', step: 'any', placeholder: 'العدد المطلوب فحصه', required: true });
  const run = async (fn, args) => {
    const { error } = await db.rpc(fn, args);
    if (error) alert(error.message);
    inspections(d);
  };
  screen(d, '🔍 الفحص', () => department(d),
    h('div', { className: 'box' }, h('form', { onsubmit: e => {
      e.preventDefault();
      if (item.value && confirm('إرسال للجودة؟ الكمية هتخرج من الرصيد لحد ما ترجع')) { e.submitter.disabled = true; run('qc_send', { p_item: +item.value, p_qty: +qty.value }); }
    } }, item, qty, h('button', { className: 'main', textContent: 'إرسال للجودة' }))),
    grid(qcHeads, list.map(x => qcRow(x, x.status === 'checked' ? button('استلام للرصيد', () => run('qc_return', { p_id: x.id }), 'main') : ''))));
}

const departmentBeforeQc = department;
department = async d => {
  await departmentBeforeQc(d);
  const page = app.querySelector('.wrap');
  if (!page) return;
  if (d.id === 'stock') {
    const parent = depts.find(x => x.id === 'stock_finished') || d;
    const tile = button('🔍 الفحص', () => inspections(parent), 'tile');
    page.querySelector(':scope > .grid')?.append(tile);
    asApps();
  }
  if (d.id === 'quality') {
    const list = await qcList();
    page.prepend(...list.filter(x => x.status === 'sent').map(x => {
      const passed = h('input', { type: 'number', min: 0, max: x.qty, step: 'any', value: x.qty });
      const note = h('input', { placeholder: 'ملاحظات الفحص', maxLength: 300 });
      return h('div', { className: 'box' }, h('h3', { textContent: `فحص #${x.id} · ${x.name} × ${x.qty}` }),
        h('label', {}, 'العدد المقبول ', passed), note, button('إرسال النتيجة للمخزن', async () => {
          if (!confirm('إرسال نتيجة الفحص؟')) return;
          check(await db.rpc('qc_check', { p_id: x.id, p_passed: +passed.value, p_note: note.value }));
          department(d);
        }, 'main'));
    }), h('h3', { textContent: 'سجل الفحص' }), grid(qcHeads, list.map(x => qcRow(x))));
  }
};

// مكالمة صوت أو فيديو: رابط غرفة يصل للطرف الآخر داخل الشات
const openChatBefore = openChat;
openChat = options => {
  const call = video => async () => {
    const link = `https://meet.jit.si/erp-${crypto.randomUUID()}${video ? '' : '#config.startWithVideoMuted=true'}`;
    const tab = window.open('', '_blank');
    check(await db.from(options.table).insert({ ...options.row, body: link }));
    if (tab) { tab.opener = null; tab.location = link; }
  };
  const bar = h('p', {}, button('📞 مكالمة', call(false)), ' ', button('🎥 فيديو', call(true)),
    options.table === 'dms' ? [' ', button('🗑 حذف المحادثة', async () => {
      if (!confirm('حذف المحادثة من عندك؟')) return;
      check(await db.rpc('dm_clear', { p_other: options.row.to_id }));
      people();
    })] : null);
  return openChatBefore({ ...options, toolbar: h('div', {}, options.toolbar, bar) });
};

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
