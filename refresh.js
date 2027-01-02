// زر تحديث البيانات في كل صفحة
let reload = null, depth = 0;
for (const name of ['home', 'department', 'payroll', 'shipments', 'voucher', 'itemsView', 'people', 'chat', 'dm', 'storeAdmin', 'storeInbox',
  'accountingModule', 'freeSheets', 'openSheet', 'sheet', 'hrBoard', 'myFile', 'staff', 'docsList', 'analytics', 'employeeDocs']) {
  const render = window[name];
  if (typeof render !== 'function') continue;
  window[name] = async (...args) => {
    // نحفظ آخر صفحة فتحها المستخدم فقط، وليس ما تستدعيه داخلها
    if (!depth) reload = () => window[name](...args);
    depth++;
    try { return await render(...args); } finally { depth--; }
  };
}
new MutationObserver(() => {
  const bar = app.querySelector('header > div');
  if (!user || !bar || bar.querySelector('.refresh')) return;
  const icon = h('button', { type: 'button', className: 'refresh dressed', ariaLabel: 'تحديث البيانات', onclick: () => reload?.() });
  icon.innerHTML = '<svg viewBox="0 0 24 24" style="margin:0"><path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/></svg>';
  bar.prepend(icon, ' ');
}).observe(app, { childList: true, subtree: true });
