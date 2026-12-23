const db = supabase.createClient(CONFIG.url, CONFIG.anonKey);
const app = document.getElementById('app');
let user, isAdmin, depts = [], mine = new Set();

// إنشاء العناصر بأمان: النصوص لا تُفسَّر كـ HTML
function h(tag, props = {}, ...kids) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids.flat().filter(k => k != null));
  return el;
}
const show = (...nodes) => app.replaceChildren(...nodes);
const check = ({ data, error, count }) => {
  if (error) { alert(error.message); throw error; }
  return count ?? data;
};
const button = (text, onclick, className = '') => h('button', { type: 'button', textContent: text, onclick, className });

function authScreen() {
  const email = h('input', { type: 'email', placeholder: 'الإيميل', required: true });
  const password = h('input', { type: 'password', placeholder: 'الباسورد', required: true, minLength: 8 });
  const creds = () => ({ email: email.value, password: password.value });
  const form = h('form', {
    onsubmit: async e => { e.preventDefault(); check(await db.auth.signInWithPassword(creds())); }
  }, email, password,
    h('button', { className: 'main', textContent: 'دخول' }),
    button('حساب جديد', async () => {
      if (!form.reportValidity()) return;
      check(await db.auth.signUp({ ...creds(), options: { emailRedirectTo: location.origin + location.pathname } }));
      alert('افتح إيميلك وأكد الحساب');
    }),
    button('الدخول بجوجل', async () => check(await db.auth.signInWithOAuth({
      provider: 'google', options: { redirectTo: location.origin + location.pathname }
    }))));
  show(h('div', { className: 'box auth' }, h('h1', { textContent: 'نظام إدارة الشركة' }), form));
}

function header(title, back) {
  return h('header', {}, h('strong', { textContent: title }),
    h('div', {}, back ? button('كل الأقسام', home) : null, ' ', button('خروج', () => db.auth.signOut())));
}

function accountingTile() {
  const tile = button('', () => {
    if (typeof accountingModule === 'function') accountingModule();
    else alert('ملف accounting.js غير محمّل');
  }, 'tile');
  tile.style.setProperty('--c', '#1f7a5c');
  tile.append('📒 المحاسبة', h('b', { textContent: 'ERP' }));
  return tile;
}

async function home() {
  mine = new Set(check(await db.from('memberships').select('dept_id').eq('user_id', user.id)).map(m => m.dept_id));
  const tiles = await Promise.all(depts.filter(d => !d.parent).map(deptTile));
  if (isAdmin || mine.size > 0) tiles.push(accountingTile());
  show(header('لوحة التحكم'), h('div', { className: 'wrap grid' }, tiles));
}

async function deptTile(d) {
  const open = isAdmin || mine.has(d.id) || mine.has(d.parent);
  const count = open
    ? check(await db.from('records').select('*', { count: 'exact', head: true }).eq('dept_id', d.id))
    : '🔒';
  const tile = button('', () => open ? department(d) : lock(d), 'tile');
  tile.style.setProperty('--c', d.color);
  tile.append(`${d.icon} ${d.name}`, h('b', { textContent: count }));
  return tile;
}

function lock(d) {
  const pass = h('input', { type: 'password', placeholder: 'باسورد القسم', required: true });
  const form = h('form', {
    onsubmit: async e => {
      e.preventDefault();
      if (check(await db.rpc('join_dept', { d: d.id, pass: pass.value }))) department(d);
      else alert('الباسورد غلط');
    }
  }, pass, h('button', { className: 'main', textContent: 'فتح القسم' }));
  form.style.setProperty('--c', d.color);
  show(header(d.name, true), h('div', { className: 'box auth' }, form));
}

function cell(field, value) {
  if (field.type === 'url' && /^https?:\/\//i.test(value || ''))
    return h('a', { href: value, target: '_blank', rel: 'noopener', textContent: 'فتح' });
  return value ?? '';
}

async function department(d) {
  const fields = check(await db.from('fields').select().eq('dept_id', d.id).order('created_at'));
  const rows = check(await db.from('records').select().eq('dept_id', d.id)
    .order('created_at', { ascending: false }).limit(500));

  const inputs = fields.map(f => h('input', { type: f.type, name: f.id, placeholder: f.label, title: f.label }));
  const add = h('form', {
    onsubmit: async e => {
      e.preventDefault();
      const data = Object.fromEntries(inputs.filter(i => i.value).map(i => [i.name, i.value]));
      if (!Object.keys(data).length) return;
      check(await db.from('records').insert({ dept_id: d.id, data }));
      department(d);
    }
  }, inputs, h('button', { className: 'main', textContent: 'إضافة' }));

  const body = h('tbody', {}, rows.map(r => h('tr', {},
    fields.map(f => h('td', {}, cell(f, r.data[f.id]))),
    h('td', {}, isAdmin ? button('حذف', async () => {
      if (!confirm('متأكد من الحذف؟')) return;
      check(await db.from('records').delete().eq('id', r.id));
      department(d);
    }) : null))));

  const search = h('input', {
    type: 'search', placeholder: 'بحث…',
    oninput: () => [...body.rows].forEach(tr => tr.hidden = !tr.textContent.includes(search.value))
  });
  const table = h('div', { className: 'scroll' }, h('table', {},
    h('thead', {}, h('tr', {}, fields.map(f => h('th', { textContent: f.label })), h('th'))), body));

  const subs = await Promise.all(depts.filter(x => x.parent === d.id).map(deptTile));
  const parent = depts.find(x => x.id === d.parent);
  const page = h('div', { className: 'wrap' },
    parent ? h('p', {}, button(`رجوع إلى ${parent.name}`, () => department(parent))) : null,
    subs.length ? h('div', { className: 'box grid' }, subs) : null,
    h('div', { className: 'box' }, add),
    h('div', { className: 'box' }, search, table),
    isAdmin ? adminPanel(d) : null);
  const top = header(`${d.icon} ${d.name}`, true);
  [top, page].forEach(el => el.style.setProperty('--c', d.color));
  show(top, page);
}

function adminPanel(d) {
  const label = h('input', { placeholder: 'اسم البند الجديد', required: true });
  const type = h('select', {}, [['text', 'نص'], ['number', 'رقم'], ['date', 'تاريخ'], ['time', 'وقت'], ['url', 'رابط']]
    .map(([value, textContent]) => h('option', { value, textContent })));
  const pass = h('input', { type: 'password', placeholder: 'باسورد جديد للقسم', required: true, minLength: 8 });
  return h('div', { className: 'box' }, h('h3', { textContent: 'إعدادات الإدارة' }),
    h('form', { onsubmit: async e => {
      e.preventDefault();
      check(await db.from('fields').insert({ dept_id: d.id, label: label.value, type: type.value }));
      department(d);
    } }, label, type, h('button', { textContent: 'إضافة بند' })),
    h('p'),
    h('form', { onsubmit: async e => {
      e.preventDefault();
      check(await db.rpc('set_dept_password', { d: d.id, pass: pass.value }));
      e.target.reset();
      alert('تم حفظ الباسورد');
    } }, pass, h('button', { textContent: 'حفظ الباسورد' })));
}

db.auth.onAuthStateChange((_event, session) => {
  // setTimeout يمنع تعليق مكتبة Supabase داخل هذا الحدث
  setTimeout(async () => {
    if (!session) { user = null; return authScreen(); }
    if (user?.id === session.user.id) return;
    user = session.user;
    isAdmin = check(await db.from('profiles').select('is_admin').eq('id', user.id).single()).is_admin;
    depts = check(await db.from('departments').select().order('sort'));
    home();
  });
});
