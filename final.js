// الكاميرا المباشرة، علامات الأذونات، خلفيات الشركة، والتنقل
const cameraOnly = () => app.querySelectorAll('input[type=file]:not([data-cam]):not([data-gallery])').forEach(input => {
  input.dataset.cam = '1';
  if (input.closest('.chatx')) return;
  const video = input.accept.startsWith('video');
  input.accept = video ? 'video/*' : 'image/*';
  input.capture = 'environment';
  if (input.required) { input.required = false; input.dataset.need = '1'; }
  if (input.hidden) return;
  input.hidden = true;
  const open = h('button', { type: 'button', className: 'cam dressed', textContent: video ? '🎥 تصوير فيديو' : '📷 فتح الكاميرا', onclick: () => input.click() });
  input.addEventListener('change', () => { if (input.files[0]) open.textContent = '✅ تم التصوير (اضغط للإعادة)'; });
  input.before(open);
});
document.addEventListener('submit', e => {
  if ([...e.target.querySelectorAll('input[data-need]')].some(i => !i.files.length)) {
    e.preventDefault();
    e.stopImmediatePropagation();
    alert('صوّر المستند أولاً');
  }
}, true);

// علامة على إذن الصرف والاستلام
function flagPermits(d) {
  if (!WH[d.id]) return;
  const total = word => notices.filter(n => n.dept === d.id && n.label.includes(word)).reduce((t, n) => t + n.total, 0);
  app.querySelectorAll('.actions button').forEach(b => {
    const count = b.textContent.includes('استلام') ? total('استلام') : b.textContent.includes('صرف') ? total('صرف') : 0;
    if (count && !b.querySelector('.flag')) b.append(h('span', { className: 'flag', textContent: count }));
  });
}
const departmentBeforeFinal = department;
department = async d => { await departmentBeforeFinal(d); flagPermits(d); };

// خلفية موحدة للشركة يختارها الأدمن
const WALLS = {
  'الأصلية': '', 'ليل أزرق': 'linear-gradient(160deg,#0f172a,#1e3a8a)', 'زمردي': 'linear-gradient(160deg,#022c22,#0f766e)',
  'بنفسجي': 'linear-gradient(160deg,#1e1b4b,#7e22ce)', 'غروب': 'linear-gradient(160deg,#431407,#9d174d)', 'فحمي': 'linear-gradient(160deg,#09090b,#3f3f46)'
};
function applyWall(value) {
  const safe = /^(linear-gradient\([#\w,()%. ]+\)|url\("https:\/\/[\w.-]+\.supabase\.co\/[\w\/.-]+"\))$/.test(value || '');
  document.body.classList.toggle('custom', safe);
  if (safe) document.body.style.setProperty('--wall', value);
  try { localStorage.setItem('wall', value || ''); } catch {}
}
try { applyWall(localStorage.getItem('wall')); } catch {}
db.rpc('get_wall').then(({ data, error }) => { if (!error) applyWall(data); });

async function wallpapers() {
  const pick = async value => { check(await db.rpc('set_wall', { p_value: value })); applyWall(value); };
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
  file.dataset.gallery = '1';
  file.onchange = async () => {
    if (!file.files[0]) return;
    const path = await uploadPicture(file.files[0]);
    await pick(`url("${CONFIG.url}/storage/v1/object/public/products/${path}")`);
  };
  show(header('🖼 خلفية الشركة', true), h('div', { className: 'wrap' },
    h('div', { className: 'swatches' }, Object.entries(WALLS).map(([name, value]) => {
      const b = button(name, () => pick(value));
      if (value) b.style.background = value;
      return b;
    })), h('p', {}, button('📁 صورة من الموبايل', () => file.click(), 'main'), file)));
}
const homeBeforeFinal = home;
home = async () => {
  await homeBeforeFinal();
  if (isAdmin) app.querySelector('header > div')?.prepend(button('🖼', wallpapers), ' ');
};

// سهم رجوع في كل صفحة داخلية، وزر الرجوع في الموبايل يعمل نفس الشيء
const atHome = () => !!app.querySelector('.wrap.grid > .tile.app');
function goBack() {
  const inside = [...app.querySelectorAll('.wrap button, .chatx .top button')].find(b => b.textContent.startsWith('رجوع') || b.ariaLabel === 'رجوع');
  inside ? inside.click() : home();
}
new MutationObserver(() => {
  cameraOnly();
  if (!user) return;
  if (!history.state?.erp) history.pushState({ erp: 1 }, '');
  const bar = app.querySelector('header > div');
  if (bar && !atHome() && !bar.querySelector('.back')) bar.prepend(h('button', { type: 'button', className: 'back dressed', textContent: '➜', ariaLabel: 'للخلف', onclick: goBack }), ' ');
}).observe(app, { childList: true, subtree: true });
addEventListener('popstate', () => { if (user && !atHome()) { history.pushState({ erp: 1 }, ''); goBack(); } });

// مسح المنتج من شاشة منتجات المتجر
const adminBeforeDelete = storeAdmin;
storeAdmin = async d => {
  await adminBeforeDelete(d);
  const items = check(await db.rpc('store_admin'));
  app.querySelectorAll('.products > .box').forEach((card, n) => {
    const item = items[n];
    if (!item) return;
    card.append(h('p', {}, button('🗑 مسح المنتج', async () => {
      if (!confirm(`مسح "${item.name}" (${item.code})؟\nهيتشال من المتجر ومن المخزن كمان`)) return;
      check(await db.rpc('delete_item', { p_item: item.id }));
      storeAdmin(d);
    })));
  });
};
