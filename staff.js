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
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    e.submitter.disabled = true;
    staff(check(await db.rpc('create_employee', { full_name: name.value, prefix: prefix.value.toUpperCase() })));
  } }, name, prefix, h('button', { className: 'main', textContent: 'إنشاء حساب' }));

  const secret = created && h('div', { className: 'box' },
    h('p', { textContent: 'انسخ البيانات الآن، الباسورد لن يظهر مرة أخرى' }),
    h('p', { dir: 'ltr', textContent: `${created.code}  /  ${created.password}` }),
    button('نسخ', () => navigator.clipboard.writeText(`كود الموظف: ${created.code}\nالباسورد: ${created.password}`)));

  const rows = list.map(p => h('tr', {},
    h('td', { textContent: p.code }), h('td', { textContent: p.name }),
    h('td', { textContent: p.active ? 'يعمل' : 'موقوف' }),
    h('td', {},
      button('باسورد جديد', async () => {
        if (confirm(`باسورد جديد لـ ${p.name}؟`))
          staff({ code: p.code, password: check(await db.rpc('reset_employee', { uid: p.id })) });
      }), ' ',
      button(p.active ? 'إيقاف' : 'تفعيل', async () => {
        if (!confirm(`${p.active ? 'إيقاف' : 'تفعيل'} ${p.name}؟`)) return;
        check(await db.rpc('set_employee_active', { uid: p.id, enabled: !p.active }));
        staff();
      }))));

  show(header('👤 حسابات الموظفين', true), h('div', { className: 'wrap' },
    h('div', { className: 'box' }, form), secret,
    h('div', { className: 'box scroll' }, h('table', {}, h('tbody', {}, rows)))));
}

const openHome = home;
home = async () => {
  await openHome();
  if (isAdmin)
    app.querySelector('.wrap')?.prepend(button('👤 حسابات الموظفين', () => staff(), 'tile'));
};
