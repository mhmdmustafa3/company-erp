// المرتبات، وتسليم الإنتاج للمخازن
const OVERTIME_RATE = 1.35, DAYS = 22, WEEKEND = [4, 5]; // الخميس والجمعة
const round2 = n => Math.round(n * 100) / 100;
const salaryOf = (salary, p = {}) => {
  const day = salary / DAYS;
  const overtime = (+p.overtime || 0) * day / 8 * OVERTIME_RATE;
  const absence = (+p.absent || 0) * day;
  const earned = salary + overtime + (+p.bonus || 0);
  const cut = absence + (+p.advances || 0) + (+p.penalties || 0);
  return { day, overtime, absence, earned, cut, net: earned - cut };
};

// الغياب والإضافي من البصمة والإجازات المقبولة (حتى أمس)
function fromAttendance(month, attendance, leaves) {
  const [y, m] = month.split('-').map(Number);
  const weekend = day => WEEKEND.includes(new Date(`${day}T00:00:00Z`).getUTCDay());
  const days = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
    .filter(day => day < today() && !weekend(day));
  const present = new Set(attendance.map(a => a.day));
  const absent = days.filter(day => !present.has(day) && !leaves.some(l => day >= l.from_day && day <= l.to_day)).length;
  const overtime = attendance.filter(a => a.check_out).reduce((total, a) => {
    const hours = (new Date(a.check_out) - new Date(a.check_in)) / 36e5;
    return total + (weekend(a.day) ? hours : Math.max(0, hours - 8));
  }, 0);
  return { present: present.size, absent: Math.min(DAYS, absent), overtime: round2(overtime) };
}

document.head.append(h('style', { textContent: `
  .slip h2{margin:0} .slip .who{display:flex;gap:12px;align-items:center;border-bottom:3px solid var(--c);padding-bottom:12px}
  .slip img{width:84px;height:84px;border-radius:50%;object-fit:cover}
  .line{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--line)}
  .line input{width:130px;text-align:center;padding:6px}
  .slip h3.plus{border-color:#22c55e} .slip h3.minus{border-color:#ef4444}
  .net{display:flex;justify-content:space-between;background:#22c55e;color:#06210f;border-radius:14px;padding:14px;font-size:1.3rem;font-weight:800;margin-top:12px}
  @media print{header,.fab,.no-print{display:none!important}.wrap>:not(.slip){display:none!important}*{color:#000!important;background:#fff!important;box-shadow:none!important}}` }));

async function payroll(d, month = today().slice(0, 7), uid) {
  const [y, m] = month.split('-').map(Number);
  const first = `${month}-01`, last = `${month}-${new Date(y, m, 0).getDate()}`;
  const people = check(await db.from('profiles').select().not('code', 'is', null).eq('active', true).order('code'));
  const info = check(await db.from('hr_info').select());
  const rows = check(await db.from('payroll').select().eq('month', first));
  const sections = check(await db.from('departments').select('id,name'));
  const attendance = check(await db.from('attendance').select().gte('day', first).lte('day', last));
  const leaves = check(await db.from('leaves').select().eq('status', 'approved').lte('from_day', last).gte('to_day', first));
  const calc = id => {
    const saved = rows.find(r => r.user_id === id) || {};
    const auto = fromAttendance(month, attendance.filter(a => a.user_id === id), leaves.filter(l => l.user_id === id));
    const useAuto = saved.auto ?? true;
    return { ...saved, auto: useAuto, present: auto.present, absent: useAuto ? auto.absent : saved.absent, overtime: useAuto ? auto.overtime : saved.overtime, computed: auto };
  };
  const person = people.find(p => p.id === uid) || people[0];
  if (!person) return screen(d, '🧾 المرتبات', () => department(d), h('p', { textContent: 'أضف موظفين من «حسابات الموظفين» أولاً' }));
  const emp = info.find(i => i.user_id === person.id) || {};
  const data = calc(person.id);
  const monthInput = h('input', { type: 'month', value: month, onchange: () => monthInput.value && payroll(d, monthInput.value, person.id) });
  const picker = h('select', { onchange: () => payroll(d, month, picker.value) },
    people.map(p => h('option', { value: p.id, textContent: `${p.code} - ${p.name}`, selected: p.id === person.id })));

  const input = (value, type = 'number') => h('input', { type, value: value ?? 0, min: 0, step: 'any' });
  const name = input(person.name, 'text'), job = input(emp.job || '', 'text'), salary = input(emp.salary);
  const f = { absent: input(data.absent), overtime: input(data.overtime), bonus: input(data.bonus), advances: input(data.advances), penalties: input(data.penalties) };
  const auto = h('input', { type: 'checkbox', checked: data.auto });
  const out = Object.fromEntries(['day', 'overtime', 'absence', 'earned', 'cut', 'net'].map(k => [k, h('strong')]));
  const values = () => Object.fromEntries(Object.entries(f).map(([k, el]) => [k, +el.value || 0]));
  const paint = () => {
    f.absent.disabled = f.overtime.disabled = auto.checked;
    if (auto.checked) { f.absent.value = data.computed.absent; f.overtime.value = data.computed.overtime; }
    const r = salaryOf(+salary.value || 0, values());
    for (const [k, el] of Object.entries(out)) el.textContent = r[k].toFixed(2);
  };
  auto.onchange = paint;
  [salary, ...Object.values(f)].forEach(el => el.oninput = paint);
  const line = (label, value) => h('div', { className: 'line' }, h('span', { textContent: label }), value);

  const photoFile = h('input', { type: 'file', accept: 'image/*', hidden: true });
  const avatar = h('div', {}, button('📷', () => photoFile.click()));
  photoFile.onchange = () => { if (photoFile.files[0]) avatar.firstChild.textContent = '✅'; };
  if (emp.photo) db.storage.from('hrfiles').createSignedUrl(emp.photo, 600).then(({ data }) =>
    data && avatar.prepend(h('img', { src: data.signedUrl, alt: 'صورة الموظف' })));

  const save = button('💾 حفظ', async () => {
    save.disabled = true;
    let path = null;
    if (photoFile.files[0]) {
      path = `${person.id}/photo-${crypto.randomUUID()}.jpg`;
      check(await db.storage.from('hrfiles').upload(path, await shrink(photoFile.files[0]), { contentType: 'image/jpeg' }));
    }
    check(await db.rpc('hr_save', { p_uid: person.id, p_name: name.value, p_job: job.value, p_salary: +salary.value || 0, p_photo: path }));
    check(await db.from('payroll').upsert({ user_id: person.id, month: first, auto: auto.checked, ...values(), net: salaryOf(+salary.value || 0, values()).net }));
    alert('تم الحفظ');
    payroll(d, month, person.id);
  }, 'main');

  const heads = ['الكود', 'الاسم', 'الراتب', 'حضور', 'غياب', 'إضافي (ساعة)', 'قيمة الإضافي', 'مكافآت', 'الخصومات', 'صافي المرتب'];
  let total = 0;
  const list = people.map(p => {
    const e = info.find(i => i.user_id === p.id) || {}, r = calc(p.id), c = salaryOf(+e.salary || 0, r);
    total += c.net;
    return [p.code, p.name, +e.salary || 0, r.present, r.absent || 0, r.overtime || 0, c.overtime.toFixed(2), r.bonus || 0, c.cut.toFixed(2), c.net.toFixed(2)];
  });
  list.push(['', 'الإجمالي', '', '', '', '', '', '', '', total.toFixed(2)]);
  const exportCsv = () => {
    const csv = [heads, ...list].map(r => r.map(v => `"${String(v).replace(/^[=+@]/, "'$&").replaceAll('"', '""')}"`).join(',')).join('\r\n');
    h('a', { href: URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })), download: `salaries-${month}.csv` }).click();
  };

  screen(d, '🧾 المرتبات', () => department(d),
    h('div', { className: 'box' }, monthInput, ' ', picker),
    h('div', { className: 'box slip' },
      h('div', { className: 'who' }, avatar, photoFile, h('div', {}, h('h2', { textContent: person.name }),
        h('div', { textContent: `${person.code} · ${sections.find(s => s.id === person.dept_id)?.name || 'بدون قسم'} · ${month}` }))),
      line('الاسم', name), line('المسمى الوظيفي', job), line('الراتب الأساسي', salary),
      line(`قيمة اليوم (÷ ${DAYS})`, out.day), line('أيام الحضور', h('strong', { textContent: data.present })),
      line('حساب تلقائي من البصمة', auto),
      h('h3', { className: 'plus', textContent: 'الاستحقاقات' }),
      line('ساعات إضافية', f.overtime), line('قيمة الإضافي', out.overtime), line('مكافآت', f.bonus), line('إجمالي الاستحقاق', out.earned),
      h('h3', { className: 'minus', textContent: 'الخصومات' }),
      line('أيام الغياب', f.absent), line('قيمة الغياب', out.absence), line('السلف', f.advances), line('الجزاءات', f.penalties), line('إجمالي الخصم', out.cut),
      h('div', { className: 'net' }, h('span', { textContent: 'صافي المرتب' }), out.net),
      h('p', { className: 'no-print' }, save, ' ', button('🖨 طباعة', () => window.print()), ' ',
        button('🗑 حذف حركات الشهر', async () => {
          if (!confirm(`حذف حركات ${person.name} لشهر ${month}؟`)) return;
          check(await db.from('payroll').delete().eq('user_id', person.id).eq('month', first));
          payroll(d, month, person.id);
        }), ' ', isAdmin ? button('🔑 باسورد جديد', async () => {
          if (!confirm(`باسورد جديد لـ ${person.name}؟`)) return;
          prompt(`انسخه الآن. الكود ${person.code}`, check(await db.rpc('reset_employee', { uid: person.id })));
        }) : null)),
    h('h3', { textContent: `كشف مرتبات ${month}` }), grid(heads, list), button('⬇ تصدير Excel', exportCsv));
  paint();
}

const STAGE = { made: '🏭 عند الإنتاج', sent: '🚚 منتظر استلام المخزن', received: '✅ دخل المخزن' };
const productionList = async () => check(await db.from('productions').select('*, items(name, unit, category)').order('id', { ascending: false }).limit(100));

const departmentBeforePay = department;
department = async d => {
  await departmentBeforePay(d);
  const page = app.querySelector('.wrap');
  if (!page) return;
  if (d.id === 'hr') {
    page.querySelectorAll(':scope > .box').forEach(el => {
      if (el.querySelector('form') && el.querySelector('h3')?.textContent !== 'إعدادات الإدارة') el.remove();
    });
    page.prepend(button('🧾 كشف المرتبات', () => payroll(d), 'main'));
  }
  if (d.id === 'production') {
    const list = await productionList();
    page.prepend(h('h3', { textContent: 'الإنتاج المصنّع' }), grid(['رقم', 'المنتج', 'الكمية', 'التاريخ', 'الحالة', ''], list.map(x =>
      [x.id, x.items.name, `${x.qty} ${x.items.unit}`, new Date(x.created_at).toLocaleDateString('ar-EG'), STAGE[x.stage],
        x.stage === 'made' ? button('تسليم للمخزن', async () => {
          if (!confirm('تسليم الإنتاج للمخزن؟')) return;
          check(await db.rpc('deliver_production', { p_id: x.id }));
          department(d);
        }, 'main') : ''])));
  }
};

// استلام الإنتاج داخل إذن استلام المخزن
const voucherBeforePay = voucher;
voucher = async (d, dir) => {
  await voucherBeforePay(d, dir);
  if (dir !== 'in') return;
  const list = (await productionList()).filter(x => x.stage === 'sent' && x.items.category === WH[d.id]);
  app.querySelector('.wrap > p')?.after(...list.map(x => h('div', { className: 'box' },
    h('h3', { textContent: `إنتاج #${x.id} · ${x.items.name} × ${x.qty}` }),
    button('تأكيد استلام الإنتاج', async () => {
      if (!confirm('تأكيد الاستلام؟ الرصيد هيزيد')) return;
      check(await db.rpc('receive_production', { p_id: x.id }));
      voucher(d, dir);
    }, 'main'))));
};
