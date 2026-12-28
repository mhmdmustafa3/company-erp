// المحادثات الخاصة بإشعاراتها، وتنبيهات تختفي بعد رؤيتها
document.head.append(h('style', { textContent: `
  .note-work{border:2px solid #f59e0b}
  .note-info{border:2px dashed #34d399;font-size:.9rem;transition:opacity .6s}
  .toast{position:fixed;top:90px;left:5%;width:90%;z-index:40;background:#c98cff;color:#111;border:0;font-weight:800;box-shadow:0 8px 24px #0008}
  .chat-row{width:100%;text-align:start;margin-bottom:8px;display:block}
  .chat-row small{display:block;opacity:.7}` }));

const dmList = async () => (await db.rpc('dm_list')).data || [];

people = async () => {
  const list = await dmList();
  const rows = list.map(p => {
    const row = button('', () => dm({ id: p.id, name: p.name }), 'chat-row');
    row.append(h('strong', { textContent: `${p.unread ? `🔴 ${p.unread} · ` : ''}${p.code} · ${p.name}` }),
      h('small', { textContent: p.last_at ? `${p.last_body} · ${new Date(p.last_at).toLocaleString('ar-EG')}` : 'ابدأ محادثة' }));
    return row;
  });
  show(header('💬 المحادثات الخاصة', true), h('div', { className: 'wrap' }, rows.length ? rows : h('p', { textContent: 'لا يوجد موظفون آخرون' })));
};

const dmBefore = dm;
dm = p => {
  dmBefore(p);
  const read = () => db.rpc('dm_read', { p_other: p.id });
  read();
  setTimeout(() => {
    const list = app.querySelector('.msgs');
    const timer = setInterval(() => list?.isConnected ? read() : clearInterval(timer), 4000);
  }, 1500);
};

// تنبيه برسالة جديدة في أي صفحة
let lastUnread = 0;
async function checkMessages() {
  if (!user) return;
  const list = await dmList();
  const unread = list.reduce((t, p) => t + p.unread, 0);
  const tile = [...app.querySelectorAll('.tile.app')].find(t => t.querySelector('.lbl').textContent === 'محادثة خاصة');
  if (tile) {
    tile.querySelector('.badge')?.remove();
    if (unread) tile.querySelector('.ico').append(h('span', { className: 'badge', textContent: unread }));
  }
  if (unread > lastUnread && !app.querySelector('.msgs')) {
    const from = list.find(p => p.unread);
    const toast = button(`💬 رسالة جديدة من ${from.name}`, () => { toast.remove(); dm({ id: from.id, name: from.name }); }, 'toast');
    document.body.append(toast);
    navigator.vibrate?.(200);
    setTimeout(() => toast.remove(), 8000);
  }
  lastUnread = unread;
}
setInterval(checkMessages, 15000);

const homeBeforeExtra = home;
home = async () => {
  await homeBeforeExtra();
  await checkMessages();
};

const departmentBeforeExtra = department;
department = async d => {
  await departmentBeforeExtra(d);
  app.querySelectorAll('.wrap > .box').forEach(box => {
    if (!box.textContent.includes('🔔') && !box.querySelector('button svg + *, button')?.textContent.match(/منتظر|طلبات|أذونات|أوامر|شحنات|خامات|أصناف/)) return;
    if (box.children.length > 1) return;
    const info = box.textContent.includes('وصلت');
    box.classList.add(info ? 'note-info' : 'note-work');
    if (info) setTimeout(() => { box.style.opacity = 0; setTimeout(() => box.remove(), 600); }, 6000);
  });
  await db.rpc('mark_seen', { p_dept: d.id });
};
