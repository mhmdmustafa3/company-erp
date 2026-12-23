// مديول الحسابات: شجرة الحسابات، القيود اليومية، وميزان المراجعة
async function accountingModule() {
  const accountsRes = await db.from('accounts').select('*').order('code');
  const accounts = check(accountsRes);

  const linesRes = await db
    .from('journal_lines')
    .select('account_id, debit, credit, journal_entries!inner(status)')
    .eq('journal_entries.status', 'posted');
  const lines = check(linesRes);

  const totalsByAcc = {};
  for (const l of lines || []) {
    totalsByAcc[l.account_id] ??= { debit: 0, credit: 0 };
    totalsByAcc[l.account_id].debit += Number(l.debit || 0);
    totalsByAcc[l.account_id].credit += Number(l.credit || 0);
  }

  // نموذج إضافة حساب
  const codeIn = h('input', { placeholder: 'كود الحساب (مثال 1103)', required: true });
  const nameIn = h('input', { placeholder: 'اسم الحساب', required: true });
  const typeIn = h('select', {},
    h('option', { value: 'asset', textContent: 'أصول' }),
    h('option', { value: 'liability', textContent: 'خصوم' }),
    h('option', { value: 'equity', textContent: 'حقوق ملكية' }),
    h('option', { value: 'revenue', textContent: 'إيرادات' }),
    h('option', { value: 'expense', textContent: 'مصروفات' })
  );
  const openIn = h('input', { type: 'number', step: '0.01', placeholder: 'رصيد افتتاحي', value: '0' });

  const addAccountBox = h('div', { className: 'box' },
    h('h3', { textContent: 'إضافة حساب جديد' }),
    h('form', {
      onsubmit: async e => {
        e.preventDefault();
        const res = await db.from('accounts').insert({
          code: codeIn.value.trim(),
          name: nameIn.value.trim(),
          type: typeIn.value,
          opening_balance: Number(openIn.value || 0)
        });
        check(res);
        accountingModule();
      }
    }, codeIn, nameIn, typeIn, openIn, button('➕ إضافة حساب', null, 'main'))
  );

  // نموذج قيد يومية بسيط (سطر مدين + سطر دائن)
  const dateIn = h('input', { type: 'date', value: new Date().toISOString().slice(0, 10), required: true });
  const descIn = h('input', { placeholder: 'بيان القيد (مثال: سداد مرتبات / فاتورة عميل)', required: true });
  const refIn = h('input', { placeholder: 'مرجع (اختياري)' });
  const drAcc = h('select', {}, (accounts || []).map(a => h('option', { value: a.id, textContent: `${a.code} - ${a.name}` })));
  const crAcc = h('select', {}, (accounts || []).map(a => h('option', { value: a.id, textContent: `${a.code} - ${a.name}` })));
  const amtIn = h('input', { type: 'number', step: '0.01', min: '0.01', placeholder: 'المبلغ', required: true });

  const entryBox = h('div', { className: 'box' },
    h('h3', { textContent: 'تسجيل قيد يومية متوازن' }),
    h('form', {
      onsubmit: async e => {
        e.preventDefault();
        const amount = Number(amtIn.value);
        if (drAcc.value === crAcc.value) return alert('اختر حساباً مختلفاً للمدين والدائن.');
        if (!(amount > 0)) return alert('أدخل مبلغاً صحيحاً.');

        const entryRes = await db.from('journal_entries').insert({
          entry_date: dateIn.value,
          description: descIn.value.trim(),
          reference: refIn.value.trim() || null,
          status: 'posted'
        }).select().single();
        const entry = check(entryRes);

        const linesInsertRes = await db.from('journal_lines').insert([
          { entry_id: entry.id, account_id: drAcc.value, debit: amount, credit: 0 },
          { entry_id: entry.id, account_id: crAcc.value, debit: 0, credit: amount }
        ]);

        if (linesInsertRes.error) {
          await db.from('journal_entries').delete().eq('id', entry.id);
          return alert(linesInsertRes.error.message || 'تعذر ترحيل سطور القيد');
        }

        alert('تم ترحيل القيد بنجاح');
        accountingModule();
      }
    }, dateIn, descIn, refIn, drAcc, crAcc, amtIn, button('💾 ترحيل القيد', null, 'main'))
  );

  // ميزان المراجعة
  let sumDr = 0, sumCr = 0;
  const rows = (accounts || []).map(a => {
    const t = totalsByAcc[a.id] || { debit: 0, credit: 0 };
    const open = Number(a.opening_balance || 0);
    const isDebitNormal = ['asset', 'expense'].includes(a.type);
    const balance = isDebitNormal
      ? open + t.debit - t.credit
      : open + t.credit - t.debit;

    const drBal = balance >= 0 && isDebitNormal ? balance : (balance < 0 && !isDebitNormal ? Math.abs(balance) : 0);
    const crBal = balance >= 0 && !isDebitNormal ? balance : (balance < 0 && isDebitNormal ? Math.abs(balance) : 0);
    sumDr += drBal;
    sumCr += crBal;

    return h('tr', {},
      h('td', { textContent: a.code }),
      h('td', { textContent: a.name }),
      h('td', { textContent: a.type }),
      h('td', { textContent: drBal.toFixed(2) }),
      h('td', { textContent: crBal.toFixed(2) })
    );
  });

  const exportTrialBalance = () => {
    const headerRow = ['الكود', 'الحساب', 'النوع', 'مدين', 'دائن'];
    const bodyRows = (accounts || []).map(a => {
      const t = totalsByAcc[a.id] || { debit: 0, credit: 0 };
      const open = Number(a.opening_balance || 0);
      const isDebitNormal = ['asset', 'expense'].includes(a.type);
      const balance = isDebitNormal ? open + t.debit - t.credit : open + t.credit - t.debit;
      const drBal = balance >= 0 && isDebitNormal ? balance : (balance < 0 && !isDebitNormal ? Math.abs(balance) : 0);
      const crBal = balance >= 0 && !isDebitNormal ? balance : (balance < 0 && isDebitNormal ? Math.abs(balance) : 0);
      return [a.code, a.name, a.type, drBal.toFixed(2), crBal.toFixed(2)];
    });
    const csv = '\ufeff' + [headerRow, ...bodyRows].map(r => r.map(v => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = h('a', { href: url, download: 'trial-balance.csv' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const balanceBox = h('div', { className: 'box' },
    h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap' },
      h('h3', { textContent: `ميزان المراجعة (الفرق: ${Math.abs(sumDr - sumCr).toFixed(2)})` }),
      button('⬇ تصدير CSV', exportTrialBalance)
    ),
    h('div', { className: 'scroll' },
      h('table', {},
        h('thead', {}, h('tr', {},
          h('th', { textContent: 'الكود' }),
          h('th', { textContent: 'الحساب' }),
          h('th', { textContent: 'النوع' }),
          h('th', { textContent: 'مدين' }),
          h('th', { textContent: 'دائن' })
        )),
        h('tbody', {}, rows),
        h('tfoot', {}, h('tr', {},
          h('td', { colSpan: 3, textContent: 'الإجمالي' }),
          h('td', { textContent: sumDr.toFixed(2) }),
          h('td', { textContent: sumCr.toFixed(2) })
        ))
      )
    )
  );

  const page = h('div', { className: 'wrap' },
    h('p', {}, button('رجوع للرئيسية', () => location.reload())),
    addAccountBox,
    entryBox,
    balanceBox
  );

  show(header('📒 الحسابات', true), page);
}
