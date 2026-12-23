// المحاسبة: دليل الحسابات، القيود اليومية، ميزان المراجعة
const acctTypes = { asset: 'أصول', liability: 'خصوم', equity: 'حقوق ملكية', revenue: 'إيرادات', expense: 'مصروفات' };

async function accountingModule(d) {
  const accounts = check(await db.from('accounts').select().order('code'));
  const totals = check(await db.rpc('account_totals'));
  const submit = text => h('button', { className: 'main', textContent: text });
  const options = () => accounts.map(a => h('option', { value: a.id, textContent: `${a.code} - ${a.name}` }));

  const code = h('input', { placeholder: 'كود الحساب', required: true });
  const name = h('input', { placeholder: 'اسم الحساب', required: true });
  const type = h('select', {}, Object.entries(acctTypes).map(([value, textContent]) => h('option', { value, textContent })));
  const opening = h('input', { type: 'number', step: '0.01', placeholder: 'رصيد افتتاحي' });
  const accountForm = h('form', { onsubmit: async e => {
    e.preventDefault();
    check(await db.from('accounts').insert({ code: code.value.trim(), name: name.value.trim(), type: type.value, opening_balance: Number(opening.value || 0) }));
    accountingModule(d);
  } }, code, name, type, opening, submit('➕ إضافة حساب'));

  const date = h('input', { type: 'date', value: today(), required: true });
  const memo = h('input', { placeholder: 'بيان القيد', required: true });
  const ref = h('input', { placeholder: 'مرجع (اختياري)' });
  const dr = h('select', { title: 'مدين' }, options()), cr = h('select', { title: 'دائن' }, options());
  const amount = h('input', { type: 'number', step: '0.01', min: '0.01', placeholder: 'المبلغ', required: true });
  const entryForm = h('form', { onsubmit: async e => {
    e.preventDefault();
    if (!dr.value || dr.value === cr.value) return alert('اختار حسابين مختلفين');
    check(await db.rpc('post_entry', { p_date: date.value, p_memo: memo.value, p_ref: ref.value, p_dr: dr.value, p_cr: cr.value, p_amount: Number(amount.value) }));
    alert('تم ترحيل القيد');
    accountingModule(d);
  } }, date, memo, ref, h('label', {}, 'مدين ', dr), h('label', {}, 'دائن ', cr), amount, submit('💾 ترحيل القيد'));

  let sumDr = 0, sumCr = 0;
  const rows = accounts.map(a => {
    const t = totals.find(x => x.account_id === a.id) || { debit: 0, credit: 0 };
    const sign = ['asset', 'expense'].includes(a.type) ? 1 : -1;
    const net = sign * Number(a.opening_balance) + Number(t.debit) - Number(t.credit);
    const debit = Math.max(net, 0), credit = Math.max(-net, 0);
    sumDr += debit; sumCr += credit;
    return [a.code, a.name, acctTypes[a.type], debit.toFixed(2), credit.toFixed(2)];
  });
  const heads = ['الكود', 'الحساب', 'النوع', 'مدين', 'دائن'];
  const download = () => {
    const csv = [heads, ...rows].map(r => r.map(v => `"${String(v).replace(/^[=+@-]/, "'$&").replaceAll('"', '""')}"`).join(',')).join('\r\n');
    h('a', { href: URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })), download: 'trial-balance.csv' }).click();
  };

  const page = h('div', { className: 'wrap' },
    h('p', {}, button('رجوع', () => department(d))),
    h('div', { className: 'box' }, h('h3', { textContent: 'حساب جديد' }), accountForm),
    h('div', { className: 'box' }, h('h3', { textContent: 'قيد يومية' }), entryForm),
    h('h3', { textContent: `ميزان المراجعة (الفرق: ${Math.abs(sumDr - sumCr).toFixed(2)})` }),
    button('⬇ تصدير Excel', download),
    grid(heads, [...rows, ['', 'الإجمالي', '', sumDr.toFixed(2), sumCr.toFixed(2)]]));
  const top = header('📒 الحسابات', true);
  [top, page].forEach(el => el.style.setProperty('--c', d.color));
  show(top, page);
}

const beforeAccounting = department;
department = async d => {
  await beforeAccounting(d);
  if (d.id === 'accounting')
    app.querySelector('.wrap')?.prepend(button('📒 القيود وميزان المراجعة', () => accountingModule(d), 'main'));
};
