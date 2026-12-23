// شات الأقسام: جروبات ورسائل صوتية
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

async function chat(d, room = 'عام') {
  const rooms = check(await db.from('rooms').select('name').eq('dept_id', d.id)).map(r => r.name);
  const list = h('div', { className: 'box msgs' });
  const picker = h('select', { onchange: () => chat(d, picker.value) },
    ['عام', ...rooms].map(n => h('option', { value: n, textContent: n, selected: n === room })));
  const groupName = h('input', { placeholder: 'اسم جروب جديد', required: true, maxLength: 40 });
  const newGroup = h('form', { onsubmit: async e => {
    e.preventDefault();
    const name = groupName.value.trim();
    if (!name || name === 'عام') return;
    check(await db.from('rooms').insert({ dept_id: d.id, name }));
    chat(d, name);
  } }, groupName, h('button', { textContent: 'إنشاء جروب' }));

  const send = async message => {
    check(await db.from('messages').insert({ dept_id: d.id, room, ...message }));
    await load();
  };
  const text = h('input', { placeholder: 'رسالة…', maxLength: 2000, oninput: () => paint() });
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
    if (!file.files[0]) return;
    const path = `${d.id}/${crypto.randomUUID()}.jpg`;
    check(await db.storage.from('voice').upload(path, await shrink(file.files[0]), { contentType: 'image/jpeg' }));
    await send({ image: path });
    file.value = '';
  } });
  const photo = button('📷', () => file.click(), 'round');
  const cancel = button('✕', () => { discard = true; recorder.stop(); }, 'round');
  const action = h('button', { className: 'round main' });
  let recorder, discard = false;
  const recording = () => recorder?.state === 'recording';
  // مايك عندما تكون الخانة فارغة، وسهم إرسال عند الكتابة أو التسجيل
  function paint() {
    const arrow = recording() || text.value.trim();
    action.textContent = arrow ? '➤' : '🎤';
    action.ariaLabel = arrow ? 'إرسال' : 'تسجيل صوتي';
    cancel.hidden = !recording();
    photo.hidden = recording();
    text.disabled = recording();
    text.placeholder = recording() ? '🔴 جاري التسجيل…' : 'رسالة…';
  }
  const form = h('form', { className: 'bar', onsubmit: async e => {
    e.preventDefault();
    if (recording()) return recorder.stop();
    const body = text.value.trim();
    if (!body) return record();
    text.value = '';
    paint();
    await send({ body });
  } }, cancel, photo, text, action, file);

  async function record() {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { return alert('اسمح للمتصفح باستخدام الميكروفون، أو افتح الموقع من Chrome'); }
    const parts = [];
    discard = false;
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = e => parts.push(e.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      paint();
      if (discard || !list.isConnected) return;
      const type = recorder.mimeType.split(';')[0];
      const path = `${d.id}/${crypto.randomUUID()}.${type.split('/')[1]}`;
      check(await db.storage.from('voice').upload(path, new Blob(parts, { type }), { contentType: type }));
      await send({ voice: path });
    };
    recorder.start();
    paint();
    setTimeout(() => recording() && recorder.stop(), 120000);
  }
  paint();

  let last = 0, busy = false;
  async function load() {
    if (busy) return;
    busy = true;
    const query = db.from('messages').select().eq('dept_id', d.id).eq('room', room).gt('id', last)
      .order('id', { ascending: false }).limit(100);
    const { data, error } = await query;
    for (const m of error ? [] : data.reverse()) {
      const el = h('div', { className: m.user_id === user.id ? 'msg me' : 'msg' },
        h('small', { textContent: `${m.sender.split('@')[0]} · ${new Date(m.created_at).toLocaleString('ar-EG')}` }),
        m.body);
      if (m.voice) {
        const { data: signed } = await db.storage.from('voice').createSignedUrl(m.voice, 3600);
        if (signed) el.append(h('audio', { controls: true, src: signed.signedUrl }));
      }
      if (m.image) {
        const { data: signed } = await db.storage.from('voice').createSignedUrl(m.image, 3600);
        if (signed) el.append(h('img', { src: signed.signedUrl, alt: 'صورة', onload: () => list.scrollTop = list.scrollHeight }));
      }
      if (isAdmin) el.append(button('حذف', async () => {
        if (!confirm('تحذف الرسالة؟')) return;
        check(await db.from('messages').delete().eq('id', m.id));
        el.remove();
      }));
      list.append(el);
      last = m.id;
      list.scrollTop = list.scrollHeight;
    }
    busy = false;
  }

  const page = h('div', { className: 'wrap' },
    h('p', {}, button(`رجوع إلى ${d.name}`, () => department(d))),
    h('div', { className: 'box' }, picker, ' ', newGroup), list, form);
  const top = header(`💬 ${d.name}`, true);
  [top, page].forEach(el => el.style.setProperty('--c', d.color));
  show(top, page);
  await load();
  const timer = setInterval(() => list.isConnected ? load() : clearInterval(timer), 4000);
}

const openDepartment = department;
department = async d => {
  await openDepartment(d);
  const icon = button('💬', () => chat(d), 'main fab');
  icon.ariaLabel = 'شات القسم';
  app.querySelector('.wrap')?.append(icon);
};
