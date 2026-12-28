// دخول العملاء: المتجر وخدمة العملاء، وإدارتهم من داخل النظام
// كل جهاز يحتفظ بطلباته وبيانات صاحبه وما قرأه من ردود
const local = (key, value) => {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
  return null;
};
const replyKey = r => `${r.created_at}|${r.reply}`;
async function newReplies() {
  const tokens = savedTokens();
  if (!tokens.length) return 0;
  const { data } = await db.rpc('store_track', { p_tokens: tokens });
  const seen = local('seen') || [];
  return (data || []).filter(r => r.reply && !seen.includes(replyKey(r))).length;
}
const money = n => `${(+n).toFixed(2)} ج.م`;
const savedTokens = () => { try { return JSON.parse(localStorage.getItem('requests')) || []; } catch { return []; } };
const cart = new Map();

function guestPage(title, back, ...content) {
  const top = h('header', {}, h('strong', { textContent: title }), back ? button('رجوع', back) : null);
  show(top, h('div', { className: 'wrap' }, content));
}
async function storeHome() {
  const tile = (text, go) => button(text, go, 'tile');
  guestPage('🤝 أهلاً بيك', () => { location.hash = ''; authScreen(); },
    h('div', { className: 'grid' }, tile('🛍️ المتجر', () => shop()), tile('💬 خدمة العملاء', () => contact()), tile('📒 طلباتي', track)));
  asApps();
  const mine = [...app.querySelectorAll('.tile')].at(-1);
  const check = async () => {
    if (!mine.isConnected) return clearInterval(timer);
    const count = await newReplies();
    mine.querySelector('.badge')?.remove();
    if (count) mine.querySelector('.ico').append(h('span', { className: 'badge', textContent: count }));
  };
  const timer = setInterval(check, 20000);
  await check();
}

// بيانات العميل وإرسال الطلب
function contact(lines) {
  const name = h('input', { placeholder: 'الاسم', required: true, minLength: 2, maxLength: 80 });
  const phone = h('input', { type: 'tel', placeholder: 'رقم الموبايل', required: true });
  const message = h('textarea', { rows: 4, maxLength: 1000, required: !lines, placeholder: lines ? 'العنوان وأي ملاحظات' : 'اكتب استفسارك أو شكوتك' });
  const send = h('button', { className: 'main', textContent: lines ? 'تأكيد الطلب' : 'إرسال' });
  const me = local('me') || {};
  name.value = me.name || '';
  phone.value = me.phone || '';
  guestPage(lines ? '🧾 إتمام الطلب' : '💬 خدمة العملاء', lines ? shop : storeHome,
    h('div', { className: 'box' }, h('form', { onsubmit: async e => {
      e.preventDefault();
      send.disabled = true;
      const { data, error } = await db.rpc('store_submit', { p_kind: lines ? 'order' : 'support', p_name: name.value,
        p_phone: latin(phone.value), p_message: message.value, p_lines: lines || [] });
      if (error) { send.disabled = false; return alert(error.message); }
      try { localStorage.setItem('requests', JSON.stringify([data, ...savedTokens()].slice(0, 30))); } catch {}
      local('me', { name: name.value, phone: phone.value });
      if (lines) cart.clear();
      alert('وصلنا طلبك، وهنتواصل معاك');
      track();
    } }, name, phone, message, send)));
}

async function shop() {
  const products = check(await db.rpc('store_products'));
  const total = h('button', { className: 'main', type: 'button', style: 'width:100%' });
  const paint = () => {
    const sum = products.reduce((t, p) => t + p.price * (cart.get(p.id) || 0), 0);
    total.textContent = `🛒 إتمام الطلب: ${money(sum)}`;
    total.hidden = !sum;
  };
  total.onclick = () => contact([...cart].map(([item_id, qty]) => ({ item_id, qty })));
  guestPage('🏬 المتجر', storeHome,
    products.length ? null : h('p', { textContent: 'المنتجات هتظهر هنا قريباً' }),
    h('div', { className: 'grid' }, products.map(p => h('div', { className: 'box' },
      h('strong', { textContent: p.name }), h('p', { textContent: `${money(p.price)} / ${p.unit}` }),
      h('input', { type: 'number', min: 0, max: 1000, placeholder: 'الكمية', value: cart.get(p.id) || '', style: 'width:100%',
        oninput: e => { +e.target.value > 0 ? cart.set(p.id, +e.target.value) : cart.delete(p.id); paint(); } })))),
    total);
  paint();
}

const requestCard = r => [
  h('strong', { textContent: `${r.kind === 'order' ? '🛒 طلب شراء' : '💬 استفسار'} · ${r.status === 'done' ? 'تم' : 'قيد المتابعة'}` }),
  h('p', { textContent: new Date(r.created_at).toLocaleString('ar-EG') }),
  r.lines.map(l => h('p', { textContent: `${l.name} × ${l.qty}` })),
  r.kind === 'order' ? h('p', { textContent: `الإجمالي: ${money(r.total)}` }) : null,
  h('p', { textContent: r.message })
];

async function track() {
  const tokens = savedTokens();
  const list = tokens.length ? check(await db.rpc('store_track', { p_tokens: tokens })) : [];
  guestPage('📒 طلباتي', storeHome, list.length ? list.map(r => h('div', { className: 'box' }, requestCard(r),
    r.reply ? h('p', {}, h('strong', { textContent: `رد الشركة: ${r.reply}` })) : null))
    : h('p', { textContent: 'لا توجد طلبات على هذا الجهاز' }));
  local('seen', list.filter(r => r.reply).map(replyKey));
  // تحديث تلقائي عند وصول رد جديد
  const page = app.querySelector('.wrap');
  const timer = setInterval(async () => {
    if (!page.isConnected) return clearInterval(timer);
    if (await newReplies()) { clearInterval(timer); track(); }
  }, 20000);
}

const authBeforeStore = authScreen;
authScreen = () => {
  if (location.hash === '#store') return storeHome();
  authBeforeStore();
  app.querySelector('.auth').append(button('🛍️ دخول كعميل', () => { location.hash = 'store'; storeHome(); }, 'guest'));
};

// إدارة المتجر من داخل النظام
async function storeAdmin(d) {
  const items = check(await db.rpc('store_admin'));
  const rows = items.map(i => {
    const price = h('input', { type: 'number', min: 0, step: 'any', value: i.price });
    const visible = h('input', { type: 'checkbox', checked: i.in_store });
    price.onchange = visible.onchange = async () => check(await db.rpc('set_store', { p_item: i.id, p_price: +price.value || 0, p_show: visible.checked }));
    return [`${i.code} - ${i.name}`, price, visible];
  });
  show(header('🏪 منتجات المتجر', true), h('div', { className: 'wrap' }, button('رجوع', () => department(d)),
    grid(['المنتج', 'سعر البيع', 'يظهر للعملاء'], rows)));
}

async function storeInbox(d) {
  const list = check(await db.from('store_requests').select().order('id', { ascending: false }).limit(100));
  show(header('📨 طلبات العملاء', true), h('div', { className: 'wrap' }, button('رجوع', () => department(d)),
    list.map(r => {
      const reply = h('textarea', { rows: 2, maxLength: 1000, value: r.reply || '', placeholder: 'الرد على العميل', style: 'width:100%' });
      const save = status => async () => {
        check(await db.from('store_requests').update({ reply: reply.value, status }).eq('id', r.id));
        storeInbox(d);
      };
      return h('div', { className: 'box' }, h('p', {}, `${r.name} · `, h('a', { href: `tel:${r.phone}`, textContent: r.phone })),
        requestCard(r),
        r.kind !== 'order' ? null : r.order_id ? h('p', {}, h('strong', { textContent: `📤 راح للمخازن: أمر بيع #${r.order_id}` }))
          : h('p', {}, button('✅ تأكيد الشراء وإرسال للمخازن', async () => {
            if (!confirm('تأكيد الشراء وإرسال إذن للمخازن؟')) return;
            check(await db.rpc('convert_request', { p_id: r.id }));
            storeInbox(d);
          }, 'main')),
        reply, button('حفظ الرد', save(r.status)), ' ', button('✅ تم', save('done')), ' ', button('📲 إرسال واتساب', () => {
        if (!reply.value.trim()) return alert('اكتب الرد أولاً');
        const number = latin(r.phone).replace(/\D/g, '').replace(/^0(?=1)/, '20');
        window.open(`https://wa.me/${number}?text=${encodeURIComponent(reply.value)}`, '_blank', 'noopener');
        save(r.status)();
      }, 'main'));
    })));
}

// ترتيب أزرار القسم في عمودين
const departmentBeforeStore = department;
department = async d => {
  await departmentBeforeStore(d);
  const page = app.querySelector('.wrap');
  if (!page) return;
  if (['customers', 'sales'].includes(d.id))
    page.prepend(d.id === 'customers' ? button('🏪 منتجات المتجر', () => storeAdmin(d), 'main') : '', button('📨 طلبات العملاء', () => storeInbox(d), 'main'));
  const actions = [...page.children].filter(el => el.matches('button.main:not(.fab)') || (el.tagName === 'P' && el.querySelector(':scope > button.main:only-child')));
  if (actions.length > 1) {
    const box = h('div', { className: 'actions' });
    actions[0].before(box);
    box.append(...actions);
  }
};
