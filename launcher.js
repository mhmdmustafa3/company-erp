// شكل الأيقونات: مربع أبيض صغير واسم القسم تحته
document.head.append(h('style', { textContent: `
  .grid:has(.app){grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:18px 8px;align-content:start}
  .tile.app{background:none;border:0;padding:0;display:flex;flex-direction:column;align-items:center;gap:6px;color:var(--text);box-shadow:none;width:auto}
  .app .ico{position:relative;width:64px;height:64px;border-radius:14px;background:#fff;border-bottom:4px solid var(--c);box-shadow:0 2px 8px #0003;display:grid;place-items:center;font-size:2rem}
  .app .badge{position:absolute;top:-6px;left:-6px;min-width:22px;padding:0 6px;border-radius:11px;background:#d92d3a;color:#fff;font-size:.75rem;line-height:22px}
  .app .lbl{font-size:.78rem;line-height:1.35;text-align:center}` }));

function asApps() {
  app.querySelectorAll('.tile:not(.app)').forEach(tile => {
    const counter = tile.querySelector('b');
    const count = counter?.textContent;
    counter?.remove();
    const [icon, ...words] = tile.textContent.trim().split(' ');
    const badge = +count > 0 ? h('span', { className: 'badge', textContent: count }) : null;
    tile.classList.add('app');
    tile.replaceChildren(h('span', { className: 'ico' }, icon, badge),
      h('span', { className: 'lbl', textContent: words.join(' ').replace('مخازن: ', '') }));
  });
}
const homeBeforeApps = home;
home = async () => { await homeBeforeApps(); asApps(); };
const departmentBeforeApps = department;
department = async d => { await departmentBeforeApps(d); asApps(); };
