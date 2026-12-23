// الدخول بكود الموظف، وإدارة حسابات الموظفين (للإدارة فقط)
authScreen = () => {
  const code = h('input', { placeholder: 'كود الموظف', required: true, autocapitalize: 'characters' });
  const password = h('input', { type: 'password', placeholder: 'الباسورد', required: true });
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    const id = code.value.trim().toLowerCase();
    // الإيميل مقبول لحساب المدير القديم
    const email = id.includes('@') ? id : `${id}@company.local`;
    const { error } = await db.auth.signInWithPassword({ email, password: password.value });
    if (error) alert('الكود أو الباسورد غير صحيح');
  } }, code, password, h('button', { className: 'main', textContent: 'دخول' }));
  show(h('div', { className: 'box auth' }, h('h1', { textContent: 'نظام إدارة الشركة' }), form));
};

async function staff(created) {
  const list = check(await db.from('profiles').select().not('code', 'is', null).order('code'));
  const name = h('input', { placeholder: 'اسم الموظف', required: true });
  const prefix = h('input', { placeholder: 'حروف الكود مثل STK', required: true, pattern: '[A-Za-z]{2,5}', value: 'EMP' });
  const sections = () => allDepts.filter(d => !d.parent && d.id !== 'attendance');
  const picker = current => h('select', { required: true },
    h('option', { value: '', textContent: 'اختار القسم' }),
    sections().map(d => h('option', { value: d.id, textContent: d.name, selected: d.id === current })));
  const assign = async (uid, d) => check(await db.rpc('assign_department', { uid, d }));
  const section = picker();
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    e.submitter.disabled = true;
    const account = check(await db.rpc('create_employee', { full_name: name.value, prefix: prefix.value.toUpperCase() }));
    const { id } = check(await db.from('profiles').select('id').eq('code', account.code).single());
    await assign(id, section.value);
    staff(account);
  } }, name, section, prefix, h('button', { className: 'main', textContent: 'إنشاء حساب' }));

  const secret = created && h('div', { className: 'box' },
    h('p', { textContent: 'انسخ البيانات الآن، الباسورد لن يظهر مرة أخرى' }),
    h('p', { dir: 'ltr', textContent: `${created.code}  /  ${created.password}` }),
    button('نسخ', () => navigator.clipboard.writeText(`كود الموظف: ${created.code}\nالباسورد: ${created.password}`)));

  const rows = list.map(p => h('tr', {},
    h('td', { textContent: p.code }), h('td', { textContent: p.name }),
    h('td', {}, (() => {
      const select = picker(p.dept_id);
      select.onchange = async () => { if (select.value) { await assign(p.id, select.value); p.dept_id = select.value; } };
      return select;
    })()),
    h('td', { textContent: p.active ? 'يعمل' : 'موقوف' }),
    h('td', {},
      button('باسورد جديد', async () => {
        if (confirm(`باسورد جديد لـ ${p.name}؟`))
          staff({ code: p.code, password: check(await db.rpc('reset_employee', { uid: p.id })) });
      }), ' ',
      button(p.active ? 'إيقاف' : 'تفعيل', async () => {
        if (!confirm(`${p.active ? 'إيقاف' : 'تفعيل'} ${p.name}؟`)) return;
        check(await db.rpc('set_employee_active', { uid: p.id, enabled: !p.active }));
        if (!p.active && p.dept_id) await assign(p.id, p.dept_id);
        staff();
      }))));

  show(header('👤 حسابات الموظفين', true), h('div', { className: 'wrap' },
    h('div', { className: 'box' }, form), secret,
    h('div', { className: 'box scroll' }, h('table', {}, h('tbody', {}, rows)))));
}

// كل موظف يرى قسمه فقط، وقسم الحضور القديم مخفي (البديل: ملفي)
let allDepts = [], loadedFor;
const openHome = home;
home = async () => {
  if (loadedFor !== depts) {
    allDepts = depts;
  } 
  const own = check(await db.from('memberships').select('dept_id').eq('user_id', user.id)).map(m => m.dept_id);
  depts = allDepts.filter(d => d.id !== 'attendance' && (isAdmin || own.includes(d.id) || own.includes(d.parent)));
  loadedFor = depts;
  await openHome();
  if (isAdmin)
    app.querySelector('.wrap')?.prepend(button('👤 حسابات الموظفين', () => staff(), 'tile'));
};

// لم تعد هناك حاجة لباسورد الأقسام
const basePanel = adminPanel;
adminPanel = d => {
  const panel = basePanel(d);
  panel.querySelector('input[type=password]')?.closest('form').remove();
  return panel;
};
