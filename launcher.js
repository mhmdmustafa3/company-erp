// أيقونات زجاجية مضيئة، وفصل الأرصدة، وإخفاء السجلات حتى البحث
const P = d => `<path d="${d}"/>`, C = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const person = C(12, 8, 4) + P('M4 21c0-5 4-7 8-7s8 2 8 7');
const ICONS = { // الرمز: [اللون، الرسم]
  '🏢': ['#5cd6ff', P('M5 21V3h14v18M2 21h20M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1')],
  '🗂': ['#ffc04d', P('M3 19V5h6l2 3h10v11z M3 11h18')],
  '👥': ['#8c9bff', C(12, 7, 3) + C(5, 10, 2) + C(19, 10, 2) + P('M7 20c0-7 10-7 10 0M2 19c0-4 3-5 5-4M22 19c0-4-3-5-5-4')],
  '👤': ['#3fe0e0', person], '🙋': ['#ff9d7a', person + P('M19 11V4M21 5v5')],
  '📒': ['#ffd84d', P('M6 3h13v18H6z M4 7h4M4 12h4M4 17h4M11 7h5')],
  '💰': ['#ffc04d', P('M9 3h6l-2 4h-2z M11 7C5 10 3 21 12 21s7-11 1-14 M14 12c-4-2-5 3-2 3s2 4-2 2M12 10v9')],
  '🛒': ['#ff6b7d', P('M2 4h3l3 11h10l3-8H6') + C(9, 19, 1.5) + C(17, 19, 1.5)],
  '👷': ['#ffe14d', P('M6 9a6 6 0 0 1 12 0M4 9h16M12 3v3') + C(12, 12, 3) + P('M5 21c1-7 13-7 14 0')],
  '🏭': ['#ff6b6b', P('M3 21V9h4v5l5-4v4l5-4v4h4v7z M4 9V3h3v6M7 18h2M13 18h2')],
  '✅': ['#5ee66a', P('M4 4h16v16H4z M8 12l3 3 6-7')],
  '🛠': ['#c4d0e0', P('M14 4a5 5 0 0 0-4 7l-7 7 3 3 7-7a5 5 0 0 0 7-6l-3 3-3-1-1-3 3-3z')],
  '🏬': ['#4db8ff', P('M3 21V9l9-6 9 6v12 M7 21v-9h10v9 M7 16h10M12 16v5')],
  '🤝': ['#ffc06b', P('M2 8l4-2 5 2-4 5 3 1 3-3 6 5-3 3-3-1-2 2-9-6z M11 8l5-2 6 2v8')],
  '🚚': ['#ff9d4d', P('M2 6h12v11H2z M14 10h5l3 4v3h-8') + C(6, 18, 2) + C(17, 18, 2)],
  '🛣': ['#5ee6a0', P('M9 3L3 21M15 3l6 18M12 4v3M12 11v3M12 18v3')],
  '🛡': ['#ff5c6c', P('M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z')],
  '📹': ['#5ce0ff', P('M3 6l13 3-2 6-12-3z M16 10l4 1v4l-5-1 M7 14v4H3v3')],
  '💬': ['#c98cff', P('M4 4h16v12h-8l-5 4v-4H4z M8 10h.1M12 10h.1M16 10h.1')],
  '🤖': ['#4dc3ff', P('M5 8h14v11H5z M12 8V4M2 12v4M22 12v4M9 16h6') + C(9, 12, 1) + C(15, 12, 1)],
  '📤': ['#ff6b7d', P('M4 14v6h16v-6 M12 16V4M7 9l5-5 5 5')],
  '📥': ['#5ee66a', P('M4 14v6h16v-6 M12 4v12M7 11l5 5 5-5')],
  '🔍': ['#5cd6ff', C(10, 10, 6) + P('M15 15l6 6')],
  '🔢': ['#c4d0e0', P('M9 3L7 21M17 3l-2 18M4 9h17M3 15h17')],
  '📦': ['#ffb35c', P('M3 8l9-5 9 5v9l-9 5-9-5z M3 8l9 5 9-5M12 13v9')],
  '🧱': ['#ff8a5c', P('M3 5h18v14H3z M3 10h18M3 14h18M9 5v5M15 10v4M9 14v5')]
};

document.head.append(h('style', { textContent: `
  .grid:has(.app){grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:18px 8px;align-content:start}
  .tile.app{background:none;border:0;padding:0;display:flex;flex-direction:column;align-items:center;gap:8px;color:var(--text);width:auto}
  .app .ico{position:relative;width:68px;height:68px;border-radius:18px;display:grid;place-items:center;color:var(--n);font-size:2rem;
    background:linear-gradient(145deg,#3a4256,#1b202d);border:1.5px solid color-mix(in srgb,var(--n) 55%,transparent);
    box-shadow:0 0 14px color-mix(in srgb,var(--n) 40%,transparent),inset 0 1px 10px #ffffff1f}
  .app svg{width:40px;height:40px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;filter:drop-shadow(0 0 4px currentColor)}
  .app .badge{position:absolute;top:-6px;left:-6px;min-width:22px;padding:0 6px;border-radius:11px;background:#f03e4d;color:#fff;font-size:.75rem;line-height:22px}
  .app .lbl{font-size:.78rem;line-height:1.35;text-align:center}` }));

function asApps() {
  app.querySelectorAll('.tile:not(.app)').forEach(tile => {
    const counter = tile.querySelector('b');
    const count = counter?.textContent;
    counter?.remove();
    const [emoji, ...words] = tile.textContent.trim().split(' ');
    const [color, shape] = ICONS[emoji.replace('\ufe0f', '')] || ['#8c9bff'];
    const ico = h('span', { className: 'ico' });
    if (shape) ico.innerHTML = `<svg viewBox="0 0 24 24">${shape}</svg>`;
    else ico.textContent = emoji;
    ico.style.setProperty('--n', color);
    if (+count > 0) ico.append(h('span', { className: 'badge', textContent: count }));
    tile.classList.add('app');
    tile.replaceChildren(ico, h('span', { className: 'lbl', textContent: words.join(' ').replace('مخازن: ', '') }));
  });
}

// السجلات مخفية حتى تضغط بحث وتكتب
function searchOnly() {
  const search = app.querySelector('.wrap input[type=search]');
  const table = search?.parentElement.querySelector('.scroll');
  if (!table) return;
  table.hidden = search.hidden = true;
  search.oninput = () => {
    const q = search.value.trim();
    table.hidden = !q;
    table.querySelectorAll('tbody tr').forEach(tr => tr.hidden = !q || !tr.textContent.includes(q));
  };
  search.before(button('🔍 بحث', () => search.hidden = !search.hidden));
}

const homeBeforeApps = home;
home = async () => { await homeBeforeApps(); asApps(); };
const departmentBeforeApps = department;
department = async d => { await departmentBeforeApps(d); asApps(); searchOnly(); };

// أرصدة المواد الخام منفصلة عن المنتج التام
let balanceTab = 'raw';
const itemsBeforeTabs = itemsView;
itemsView = async (d, cat) => {
  const fixed = VIEWS[d.id]?.cat;
  balanceTab = fixed || cat || balanceTab;
  await itemsBeforeTabs(d, balanceTab);
  if (!fixed) app.querySelector('.wrap').prepend(h('div', { className: 'grid', style: 'margin-bottom:14px' },
    Object.entries(CATS).map(([key, text]) =>
      button(`أرصدة ${text}`, () => itemsView(d, key), key === balanceTab ? 'main' : ''))));
};
