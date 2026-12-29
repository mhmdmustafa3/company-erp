// الشات: الأقسام والجروبات والمحادثات الخاصة
document.head.append(h('style', { textContent: `
  .msgs{height:55vh;overflow-y:auto;display:flex;flex-direction:column;gap:8px}
  .msg{background:var(--bg);border-radius:12px;padding:8px 12px;align-self:flex-start;max-width:85%;overflow-wrap:anywhere}
  .msg.me{align-self:flex-end;border:2px solid var(--c)}
  .msg small{display:block;opacity:.7} audio{max-width:100%}
  .msg img{display:block;max-width:100%;border-radius:8px}
  form.bar{flex-wrap:nowrap;align-items:center}
  form.bar>*{flex:0 0 auto} form.bar>input:not([type=file]){flex:1;min-width:0;border-radius:24px}
  .round{width:48px;height:48px;border-radius:50%;padding:0}
  .round[hidden]{display:none}
  .fab{position:fixed;bottom:20px;left:20px;width:60px;height:60px;border-radius:50%;font-size:1.6rem;box-shadow:0 4px 12px #0006}` }));

const MIC = '<svg viewBox="0 0 24 24" width="28" height="28" fill="#fff" stroke="#fff" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path fill="none" d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6"/></svg>';
document.head.append(h('style', { textContent: '.mic{background:linear-gradient(135deg,#7cae00,#3f9100);border:0;color:#fff;display:grid;place-items:center}' }));

async function openChat({ title, color, back, table, bucket, folder, match, row, label, toolbar }) {
  const list = h('div', { className: 'box msgs' });
  const send = async message => { check(await db.from(table).insert({ ...row, ...message })); await load(); };
  const upload = async (blob, ext, type) => {
    const path = `${folder}/${crypto.randomUUID()}.${ext}`;
    check(await db.storage.from(bucket).upload(path, blob, { contentType: type }));
    return path;
  };
  const text = h('input', { placeholder: 'رسالة…', maxLength: 2000, oninput: () => paint() });
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
    if (!file.files[0]) return;
    await send({ image: await upload(await shrink(file.files[0]), 'jpg', 'image/jpeg') });
    file.value = '';
  } });
  const photo = button('📷', () => file.click(), 'round');
  const place = button('📍', () => {
    if (!confirm('إرسال موقعك الحالي؟')) return;
    navigator.geolocation.getCurrentPosition(
      p => send({ body: `https://maps.google.com/?q=${p.coords.latitude},${p.coords.longitude}` }),
      () => alert('اسمح للمتصفح بالوصول للموقع'), { enableHighAccuracy: true, timeout: 15000 });
  }, 'round');
  let recorder, discard = false;
  const recording = () => recorder?.state === 'recording';
  const cancel = button('✕', () => { discard = true; recorder.stop(); }, 'round');
  const action = h('button', { className: 'round mic' });
  function paint() {
    const arrow = recording() || text.value.trim();
    if (arrow) action.textContent = '➤'; else action.innerHTML = MIC;
    action.ariaLabel = arrow ? 'إرسال' : 'تسجيل صوتي';
    cancel.hidden = !recording();
    photo.hidden = place.hidden = text.disabled = recording();
    text.placeholder = recording() ? '🔴 جاري التسجيل…' : 'رسالة…';
  }
  async function record() {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { return alert('اسمح بالميكروفون، أو افتح الموقع من Chrome'); }
    const parts = [];
    discard = false;
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = e => parts.push(e.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      paint();
      if (discard || !list.isConnected) return;
      const type = recorder.mimeType.split(';')[0];
      await send({ voice: await upload(new Blob(parts, { type }), type.split('/')[1], type) });
    };
    recorder.start();
    paint();
    setTimeout(() => recording() && recorder.stop(), 120000);
  }
  const form = h('form', { className: 'bar', onsubmit: async e => {
    e.preventDefault();
    if (recording()) return recorder.stop();
    const body = text.value.trim();
    if (!body) return record();
    text.value = '';
    paint();
    await send({ body });
  } }, cancel, photo, place, text, action, file);
  paint();

  let last = 0, busy = false;
  const signed = async path => (await db.storage.from(bucket).createSignedUrl(path, 3600)).data?.signedUrl;
  async function load() {
    if (busy) return;
    busy = true;
    const { data } = await match(db.from(table).select()).gt('id', last).order('id', { ascending: false }).limit(100);
    for (const m of (data || []).reverse()) {
      const when = new Date(m.created_at).toLocaleString('ar-EG');
      const map = /^https:\/\/maps\.google\.com\/\?q=[-\d.,]+$/.test(m.body || '');
      const el = h('div', { className: m.user_id === user.id ? 'msg me' : 'msg' },
        h('small', {}, label(m), ` · ${when}`),
        map ? h('a', { href: m.body, target: '_blank', rel: 'noopener', textContent: '📍 عرض الموقع على الخريطة' })
          : /^https:\/\/meet\.jit\.si\/erp-[\w-]+(#[\w.=]+)?$/.test(m.body || '') ? h('a', { href: m.body, target: '_blank', rel: 'noopener', textContent: '📞 انضم للمكالمة' }) : m.body);
      if (m.voice) el.append(h('audio', { controls: true, src: await signed(m.voice) }));
      if (m.image) el.append(h('img', { src: await signed(m.image), alt: 'صورة' }));
      if (m.user_id === user.id || (isAdmin && table === 'messages')) el.append(button('حذف', async () => {
        if (!confirm('تحذف الرسالة؟')) return;
        check(await db.from(table).delete().eq('id', m.id));
        el.remove();
      }));
      list.append(el);
      last = m.id;
      list.scrollTop = list.scrollHeight;
    }
    busy = false;
  }
  const page = h('div', { className: 'wrap' }, h('p', {}, button('رجوع', back)), toolbar, list, form);
  const top = header(title, true);
  [top, page].forEach(el => el.style.setProperty('--c', color));
  show(top, page);
  await load();
  const timer = setInterval(() => list.isConnected ? load() : clearInterval(timer), 4000);
}

async function chat(d, room = 'عام') {
  const rooms = check(await db.from('rooms').select('name').eq('dept_id', d.id)).map(r => r.name);
  const picker = h('select', { onchange: () => chat(d, picker.value) },
    ['عام', ...rooms].map(n => h('option', { value: n, textContent: n, selected: n === room })));
  const group = h('input', { placeholder: 'اسم جروب جديد', required: true, maxLength: 40 });
  const create = h('form', { onsubmit: async e => {
    e.preventDefault();
    check(await db.from('rooms').insert({ dept_id: d.id, name: group.value.trim() }));
    chat(d, group.value.trim());
  } }, group, h('button', { textContent: 'إنشاء جروب' }));
  openChat({
    title: `💬 ${d.name}`, color: d.color, back: () => department(d), table: 'messages', bucket: 'voice', folder: d.id,
    row: { dept_id: d.id, room }, match: q => q.eq('dept_id', d.id).eq('room', room),
    toolbar: h('div', { className: 'box' }, picker, ' ', create),
    label: m => {
      const code = m.sender.split('@')[0].toUpperCase();
      return m.user_id === user.id ? code : button(code, () => dm({ id: m.user_id, name: code }));
    }
  });
}

function dm(p) {
  openChat({
    title: `🔒 ${p.name}`, color: '#3f9100', back: () => people(), table: 'dms', bucket: 'dm',
    folder: [user.id, p.id].sort().join('_'), row: { to_id: p.id },
    match: q => q.or(`and(user_id.eq.${user.id},to_id.eq.${p.id}),and(user_id.eq.${p.id},to_id.eq.${user.id})`),
    label: m => m.user_id === user.id ? 'أنت' : p.name
  });
}

async function people() {
  const list = check(await db.rpc('directory'));
  show(header('💬 المحادثات الخاصة', true), h('div', { className: 'wrap grid' },
    list.map(p => button(`${p.code} · ${p.name}`, () => dm(p)))));
}

// مساعد الذكاء الاصطناعي: تحويل صورة ورقة إلى جدول
function aiHelper(back) {
  const prompt = 'اقرأ الورقة في الصورة واكتب بياناتها كجدول نصي فقط: كل سطر في سطر، وافصل بين الأعمدة بعلامة |، بدون أي شرح. اكتب ؟ لأي كلمة غير واضحة.';
  const link = (text, href) => h('p', {}, h('a', { href, target: '_blank', rel: 'noopener', textContent: text }));
  show(header('🤖 المساعد الذكي', true), h('div', { className: 'wrap' },
    button('رجوع', back),
    h('div', { className: 'box' },
      h('p', { textContent: '١. انسخ الطلب. ٢. افتح المساعد وأرفق صورة الورقة. ٣. انسخ الرد. ٤. افتح الشيت ثم ⚙ ثم لصق جدول.' }),
      button('📋 نسخ الطلب', () => navigator.clipboard.writeText(prompt), 'main'),
      link('فتح Claude', 'https://claude.ai/new'), link('فتح ChatGPT', 'https://chatgpt.com'))));
}

const openDepartment = department;
department = async d => {
  await openDepartment(d);
  const icon = button('💬', () => chat(d), 'main fab');
  icon.ariaLabel = 'شات القسم';
  const robot = button('🤖', () => aiHelper(() => department(d)), 'main fab fab2');
  robot.ariaLabel = 'المساعد الذكي';
  app.querySelector('.wrap')?.append(icon, robot);
};
const homeBeforeChat = home;
home = async () => {
  await homeBeforeChat();
  app.querySelector('.wrap')?.append(
    button('💬 محادثة خاصة', () => people(), 'tile'), button('🤖 المساعد الذكي', () => aiHelper(home), 'tile'));
};
