// المرتبات، وتسليم الإنتاج للمخازن
const OVERTIME_RATE = 1.35, DAYS = 26;
const salaryOf = (salary, p = {}) => {
  const day = salary / DAYS;
  const overtime = (+p.overtime || 0) * day / 8 * OVERTIME_RATE;
  const absence = (+p.absent || 0) * day;
  return { day, overtime, absence, net: salary - absence + overtime + (+p.bonus || 0) - (+p.advances || 0) - (+p.penalties || 0) };
};

async function payroll(d, month = today().slice(0, 7), uid) {
  const people = check(await db.from('profiles').select().not('code', 'is', null).eq('active', true).order('code'));
  const info = check(await db.from('hr_info').select());
  const rows = check(await db.from('payroll').select().eq('month', `${month}-01`));
  const sections = check(await db.from('departments').select('id,name'));
  const person = people.find(p => p.id === uid) || people[0];
  const monthInput = h('input', { type: 'month', value: month, onchange: () => monthInput.value && payroll(d, monthInput.value, person?.id) });
  if (!person) return screen(d, '🧾 المرتبات', () => department(d), h('p', { textContent: 'أضف موظفين من «حسابات الموظفين» أولاً' }));
  const emp = info.find(i => i.user_id === person.id) || {};
  const saved = rows.find(r => r.user_id === person.id) || {};
  const [y, m] = month.split('-').map(Number);
  const present = check(await db.from('attendance').select('day').eq('user_id', person.id)
    .gte('day', `${month}-01`).lte('day', `${month}-${new Date(y, m, 0).getDate()}`)).length;

  const picker = h('select', { onchange: () => payroll(d, month, picker.value) },
    people.map(p => h('option', { value: p.id, textContent: `${p.code} - ${p.name}`, selected: p.id === person.id })));
  const input = (value, type = 'number') => h('input', { type, value: value ?? '', min: 0, step: 'any', style: 'width:100%' });
  const name = input(person.name, 'text'), job = input(emp.job, 'text'), salary = input(emp.salary);
  const photoFile = h('input', { type: 'file', accept: 'image/*', style: 'width:100%' });
  const fields = { absent: input(saved.absent), overtime: input(saved.overtime), advances: input(saved.advances), penalties: input(saved.penalties), bonus: input(saved.bonus) };
  const values = () => Object.fromEntries(Object.entries(fields).map(([k, el]) => [k, +el.value || 0]));
  const out = { day: h('strong'), net: h('strong') };
  const paint = () => {
    const r = salaryOf(+salary.value || 0, values());
    out.day.textContent = r.day.toFixed(2);
    out.net.textContent = r.net.toFixed(2);
  };
  [salary, ...Object.values(fields)].forEach(el => el.oninput = paint);

  const table = list => h('table', { className: 'pay' }, h('tbody', {}, list.map(([label, value]) => h('tr', {}, h('th', { textContent: label }), h('td', {}, value)))));
  const photo = h('div');
  if (emp.photo) db.storage.from('hrfiles').createSignedUrl(emp.photo, 600).then(({ data }) =>
    data && photo.append(h('img', { src: data.signedUrl, alt: 'صورة الموظف', style: 'width:140px;border-radius:12px;display:block;margin:0 auto 10px' })));

  const save = button('💾 حفظ', async () => {
    save.disabled = true;
    let path = null;
    if (photoFile.files[0]) {
      path = `${person.id}/photo-${crypto.randomUUID()}.jpg`;
      check(await db.storage.from('hrfiles').upload(path, await shrink(photoFile.files[0]), { contentType: 'image/jpeg' }));
    }
    check(await db.rpc('hr_save', { p_uid: person.id, p_name: name.value, p_job: job.value, p_salary: +salary.value || 0, p_photo: path }));
    check(await db.from('payroll').upsert({ user_id: person.id, month: `${month}-01`, ...values() }));
    alert('تم الحفظ');
    payroll(d, month, person.id);
  }, 'main');

  const list = people.map(p => {
    const e = info.find(i => i.user_id === p.id) || {}, r = rows.find(x => x.user_id === p.id) || {};
    const c = salaryOf(+e.salary || 0, r);
    return [p.code, p.name, +e.salary || 0, r.absent || 0, r.overtime || 0, c.overtime.toFixed(2), r.bonus || 0, r.advances || 0, r.penalties || 0, c.net.toFixed(2)];
  });
  const heads = ['الكود', 'الاسم', 'الراتب', 'غياب', 'ساعات إضافي', 'قيمة الإضافي', 'مكافآت', 'سلف', 'جزاءات', 'صافي المرتب'];
  const exportCsv = () => {
    const csv = [heads, ...list].map(r => r.map(v => `"${String(v).replace(/^[=+@]/, "'$&").replaceAll('"', '""')}"`).join(',')).join('\r\n');
    h('a', { href: URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })), download: `salaries-${month}.csv` }).click();
  };

  screen(d, '🧾 المرتبات', () => department(d),
    h('div', { className: 'box' }, monthInput, ' ', picker),
    h('div', { className: 'box' }, photo,
      table([['الكود', person.code], ['الاسم', name], ['القسم', sections.find(s => s.id === person.dept_id)?.name || '—'], ['المسمى الوظيفي', job], ['الراتب', salary], ['صورة الموظف', photoFile]])),
    h('div', { className: 'box' }, table([['أيام الحضور المسجلة', present], ['عدد أيام الغياب', fields.absent], ['ساعات العمل الإضافي', fields.overtime], ['قيمة اليوم', out.day],
      ['مكافآت', fields.bonus], ['السلف', fields.advances], ['الجزاءات', fields.penalties], ['صافي المرتب', out.net]]),
      h('p', {}, save, ' ', button('🗑 حذف حركات الشهر', async () => {
        if (!confirm(`حذف غياب وإضافي وسلف ${person.name} لشهر ${month}؟`)) return;
        check(await db.from('payroll').delete().eq('user_id', person.id).eq('month', `${month}-01`));
        payroll(d, month, person.id);
      }), ' ', isAdmin ? button('🔑 باسورد جديد', async () => {
        if (!confirm(`باسورد جديد لـ ${person.name}؟`)) return;
        const password = check(await db.rpc('reset_employee', { uid: person.id }));
        prompt(`انسخه الآن. الكود ${person.code}`, password);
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
