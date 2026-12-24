// الموارد البشرية: ملفي (لكل موظف) ولوحة HR
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const time = v => v ? new Date(v).toLocaleTimeString('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' }) : '—';
const states = { pending: 'قيد المراجعة', approved: 'مقبولة', rejected: 'مرفوضة' };
const grid = (heads, rows) => h('div', { className: 'box scroll' }, h('table', {},
  h('thead', {}, h('tr', {}, heads.map(t => h('th', { textContent: t })))),
  h('tbody', {}, rows.map(r => h('tr', {}, r.map(c => h('td', {}, c)))))));
const title = textContent => h('h3', { textContent });

async function myFile() {
  const days = check(await db.from('attendance').select().eq('user_id', user.id).order('day', { ascending: false }).limit(31));
  const leaves = check(await db.from('leaves').select().eq('user_id', user.id).order('from_day', { ascending: false }).limit(20));
  const from = h('input', { type: 'date', required: true, title: 'من' });
  const to = h('input', { type: 'date', required: true, title: 'إلى' });
  const reason = h('input', { placeholder: 'سبب الإجازة', required: true });
  const pass = h('input', { type: 'password', placeholder: 'باسورد جديد', minLength: 8, required: true });
  show(header('🙋 ملفي', true), h('div', { className: 'wrap' },
    button('🕘 تسجيل حضور / انصراف', async () => {
      if (!confirm('تأكيد التسجيل الآن؟')) return;
      alert(check(await db.rpc('clock')));
      myFile();
    }, 'main'),
    grid(['اليوم', 'حضور', 'انصراف'], days.map(a => [a.day, time(a.check_in), time(a.check_out)])),
    title('طلب إجازة'),
    h('div', { className: 'box' }, h('form', { onsubmit: async e => {
      e.preventDefault();
      check(await db.from('leaves').insert({ from_day: from.value, to_day: to.value, reason: reason.value }));
      myFile();
    } }, from, to, reason, h('button', { textContent: 'إرسال الطلب' }))),
    grid(['من', 'إلى', 'السبب', 'الحالة'], leaves.map(l => [l.from_day, l.to_day, l.reason, states[l.status]])),
    title('تغيير الباسورد'),
    h('div', { className: 'box' }, h('form', { onsubmit: async e => {
      e.preventDefault();
      check(await db.auth.updateUser({ password: pass.value }));
      e.target.reset();
      alert('تم تغيير الباسورد');
    } }, pass, h('button', { textContent: 'حفظ' })))));
}

async function hrBoard() {
  const people = check(await db.from('profiles').select().not('code', 'is', null).order('code'));
  const info = check(await db.from('hr_info').select());
  const present = check(await db.from('attendance').select().eq('day', today()));
  const month = check(await db.rpc('month_days'));
  const pending = check(await db.from('leaves').select().eq('status', 'pending').order('from_day'));
  const who = id => { const p = people.find(x => x.id === id); return p ? `${p.name} (${p.code})` : 'الإدارة'; };

  const staffRows = people.filter(p => p.active).map(p => {
    const row = info.find(i => i.user_id === p.id) || {};
    const field = (key, type) => h('input', { type, value: row[key] ?? '', onchange: async e => {
      check(await db.from('hr_info').upsert({ user_id: p.id, [key]: e.target.value || null }));
    } });
    const a = present.find(x => x.user_id === p.id);
    return [h('div', {}, who(p.id), ' ', button('📁 المستندات', () => employeeDocs(p.id, who(p.id), true))), field('job', 'text'), field('phone', 'tel'), field('salary', 'number'),
      time(a?.check_in), time(a?.check_out), month.find(m => m.user_id === p.id)?.days ?? 0];
  });

  const decide = (l, status) => button(states[status], async () => {
    check(await db.from('leaves').update({ status }).eq('id', l.id));
    hrBoard();
  });
  show(header('👥 لوحة الموارد البشرية', true), h('div', { className: 'wrap' },
    title('الموظفين والحضور'),
    grid(['الموظف', 'الوظيفة', 'التليفون', 'المرتب', 'حضور اليوم', 'انصراف', 'أيام الشهر'], staffRows),
    title(`طلبات الإجازة (${pending.length})`),
    grid(['الموظف', 'من', 'إلى', 'السبب', 'القرار'], pending.map(l =>
      [who(l.user_id), l.from_day, l.to_day, l.reason, h('div', {}, decide(l, 'approved'), ' ', decide(l, 'rejected'))]))));
}

const homeBase = home;
home = async () => {
  await homeBase();
  app.querySelector('.wrap')?.prepend(button('🙋 ملفي: حضور وإجازات', () => myFile(), 'tile'));
};
const departmentBase = department;
department = async d => {
  await departmentBase(d);
  if (d.id === 'hr')
    app.querySelector('.wrap')?.prepend(button('👥 لوحة الموظفين والإجازات', () => hrBoard(), 'main'));
};

// مستندات الموظف: شهادات وصور وملفات PDF
async function employeeDocs(uid, name, canEdit) {
  const list = check(await db.from('employee_docs').select().eq('user_id', uid).order('created_at', { ascending: false }));
  const label = h('input', { placeholder: 'اسم المستند (مثلاً: المؤهل)', required: true });
  const file = h('input', { type: 'file', accept: 'image/*,application/pdf', required: true });
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    const f = file.files[0];
    if (f.size > 10 * 1024 * 1024) return alert('أقصى حجم 10 ميجا');
    e.submitter.disabled = true;
    const path = `${uid}/${crypto.randomUUID()}.${f.type === 'application/pdf' ? 'pdf' : f.type.split('/')[1]}`;
    check(await db.storage.from('hrfiles').upload(path, f, { contentType: f.type }));
    check(await db.from('employee_docs').insert({ user_id: uid, title: label.value, path }));
    employeeDocs(uid, name, canEdit);
  } }, label, file, h('button', { className: 'main', textContent: 'رفع' }));

  const rows = list.map(doc => [doc.title, new Date(doc.created_at).toLocaleDateString('ar-EG'),
    h('div', {}, button('فتح', async e => {
      const { signedUrl } = check(await db.storage.from('hrfiles').createSignedUrl(doc.path, 600));
      e.target.replaceWith(h('a', { href: signedUrl, target: '_blank', rel: 'noopener', textContent: 'اضغط للعرض' }));
    }), ' ', canEdit ? button('حذف', async () => {
      if (!confirm(`حذف ${doc.title}؟`)) return;
      check(await db.storage.from('hrfiles').remove([doc.path]));
      check(await db.from('employee_docs').delete().eq('id', doc.id));
      employeeDocs(uid, name, canEdit);
    }) : null)]);

  show(header(`📁 ${name}`, true), h('div', { className: 'wrap' },
    button('رجوع', () => canEdit ? hrBoard() : myFile()),
    canEdit ? h('div', { className: 'box' }, form) : null,
    grid(['المستند', 'التاريخ', ''], rows)));
}

// دخول مباشر للمستندات من صفحة الموارد البشرية
async function docsList() {
  const list = check(await db.from('profiles').select().not('code', 'is', null).order('code'));
  show(header('📁 مستندات الموظفين', true), h('div', { className: 'wrap grid' },
    list.map(p => button(`${p.code} · ${p.name}`, () => employeeDocs(p.id, p.name, true)))));
}
const departmentBeforeDocs = department;
department = async d => {
  await departmentBeforeDocs(d);
  if (d.id === 'hr')
    app.querySelector('.wrap')?.prepend(button('📁 إضافة مستندات الموظفين', () => docsList(), 'main'));
};
