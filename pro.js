// المحادثة، المكالمات، لوحة الحسابات، ترتيب الأيقونات
document.head.append(h('style', { textContent: `
  .chatx{position:fixed;inset:0;z-index:30;display:flex;flex-direction:column;background:radial-gradient(circle at 20% 10%,#1d3b53,#0b141a 60%)}
  .chatx .top,.chatx .bar2{display:flex;align-items:center;gap:8px;padding:8px 10px;background:#111b21}
  .chatx .top strong{flex:1} .avatar{width:42px;height:42px;border-radius:50%;background:var(--c);display:grid;place-items:center;font-weight:800;color:#fff}
  .chatx .ib{background:none;border:0;font-size:1.3rem;padding:8px}
  .chatx .msgs{flex:1;height:auto;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:4px;border:0;background:none;margin:0}
  .bub{max-width:80%;padding:8px 12px;border-radius:16px;background:#202c33;align-self:flex-end;overflow-wrap:anywhere;color:#fff}
  .bub.me{background:#005c94;align-self:flex-start} .bub small{display:block;font-size:.68rem;opacity:.7;text-align:end}
  .bub img{display:block;max-width:100%;border-radius:10px} .bub a{color:#9fe0ff} .bub .who{color:#53d4a0;text-align:start;font-weight:800}
  .day{align-self:center;background:#ffffff1f;border-radius:10px;padding:2px 12px;font-size:.75rem;margin:8px}
  .tick.read{color:#53d4ff}
  .chatx form.bar{padding:8px;gap:6px} .chatx .pill{display:flex;flex:1;align-items:center;background:#202c33;border-radius:26px;min-width:0}
  .chatx .pill input{flex:1;min-width:0;border:0;background:none} 
  .call{position:fixed;inset:0;z-index:60;background:#0b141a;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;color:#fff;text-align:center}
  .call video.far{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .call video.near{position:absolute;top:16px;left:16px;width:110px;border-radius:12px}
  .call .ctl{position:absolute;bottom:40px;display:flex;gap:30px}
  .call .ctl button{width:70px;height:70px;border-radius:50%;border:0;font-size:1.7rem;color:#fff;background:#e5484d} .call .ctl .yes{background:#22a559}
  .call h2,.call p{position:relative;text-shadow:0 2px 8px #000}
  .sorting .tile{animation:shake .4s infinite alternate} .sorting .tile.pick{outline:3px solid #ffd400;border-radius:18px}
  @keyframes shake{from{transform:rotate(-2deg)}to{transform:rotate(2deg)}}` }));

openChat = async ({ title, color, back, table, bucket, folder, match, row, label, toolbar }) => {
  const isDm = table === 'dms', name = title.slice(title.indexOf(' ') + 1);
  const list = h('div', { className: 'msgs' });
  const send = async message => { check(await db.from(table).insert({ ...row, ...message })); await load(); };
  const upload = async (blob, ext, type) => {
    const path = `${folder}/${crypto.randomUUID()}.${ext}`;
    check(await db.storage.from(bucket).upload(path, blob, { contentType: type }));
    return path;
  };
  const icon = (text, onclick, aria) => h('button', { type: 'button', className: 'ib', textContent: text, onclick, ariaLabel: aria });
  const text = h('input', { placeholder: 'رسالة…', maxLength: 2000, oninput: () => paint() });
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
    if (file.files[0]) await send({ image: await upload(await shrink(file.files[0]), 'jpg', 'image/jpeg') });
    file.value = '';
  } });
  const place = icon('📍', () => confirm('إرسال موقعك الحالي؟') && navigator.geolocation.getCurrentPosition(
    p => send({ body: `https://maps.google.com/?q=${p.coords.latitude},${p.coords.longitude}` }), () => alert('اسمح بالوصول للموقع')), 'الموقع');
  let recorder, discard = false;
  const recording = () => recorder?.state === 'recording';
  const cancel = icon('✕', () => { discard = true; recorder.stop(); }, 'إلغاء التسجيل');
  const action = h('button', { className: 'round mic' });
  const paint = () => {
    if (recording() || text.value.trim()) action.textContent = '➤'; else action.innerHTML = MIC;
    cancel.hidden = !recording();
    text.placeholder = recording() ? '🔴 جاري التسجيل…' : 'رسالة…';
    text.disabled = recording();
  };
  const record = async () => {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return alert('اسمح بالميكروفون'); }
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
  };
  const form = h('form', { className: 'bar', onsubmit: async e => {
    e.preventDefault();
    if (recording()) return recorder.stop();
    const body = text.value.trim();
    if (!body) return record();
    text.value = '';
    paint();
    await send({ body });
  } }, h('div', { className: 'pill' }, text, place, icon('🖼', () => file.click(), 'صورة')), cancel, action, file);

  let last = 0, busy = false, day = '';
  const unread = new Map();
  const signed = async path => (await db.storage.from(bucket).createSignedUrl(path, 3600)).data?.signedUrl;
  async function load() {
    if (busy || document.hidden) return;
    busy = true;
    try {
      const { data } = await match(db.from(table).select()).gt('id', last).order('id', { ascending: false }).limit(100);
      for (const m of (data || []).reverse()) {
        const at = new Date(m.created_at), mine = m.user_id === user.id;
        if (at.toDateString() !== day) { day = at.toDateString(); list.append(h('div', { className: 'day', textContent: at.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' }) })); }
        const el = h('div', { className: mine ? 'bub me' : 'bub' }, isDm || mine ? null : h('small', { className: 'who' }, label(m)));
        if (/^https:\/\/maps\.google\.com\/\?q=[-\d.,]+$/.test(m.body || '')) el.append(h('a', { href: m.body, target: '_blank', rel: 'noopener', textContent: '📍 عرض الموقع' }));
        else if (m.body) el.append(m.body);
        if (m.voice) el.append(h('audio', { controls: true, src: await signed(m.voice) }));
        if (m.image) el.append(h('img', { src: await signed(m.image), alt: 'صورة' }));
        const tick = isDm && mine ? h('span', { className: m.read_at ? 'tick read' : 'tick', textContent: m.read_at ? ' ✓✓' : ' ✓' }) : null;
        if (tick && !m.read_at) unread.set(m.id, tick);
        el.append(h('small', {}, at.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }), tick));
        if (mine || (isAdmin && !isDm)) el.onclick = async () => {
          if (!confirm('حذف الرسالة؟')) return;
          check(await db.from(table).delete().eq('id', m.id));
          el.remove();
        };
        list.append(el);
        last = m.id;
        list.scrollTop = list.scrollHeight;
      }
      if (unread.size) {
        const { data: read } = await db.from('dms').select('id').in('id', [...unread.keys()]).not('read_at', 'is', null);
        for (const { id } of read || []) { const t = unread.get(id); t.textContent = ' ✓✓'; t.classList.add('read'); unread.delete(id); }
      }
    } finally { busy = false; }
  }
  const top = h('div', { className: 'top' }, icon('➜', back, 'رجوع'), h('span', { className: 'avatar', textContent: name.trim()[0] }), h('strong', { textContent: name }),
    isDm ? [icon('📞', () => startCall(row.to_id, name, false), 'مكالمة صوتية'), icon('🎥', () => startCall(row.to_id, name, true), 'مكالمة فيديو'),
      icon('🗑', async () => { if (confirm('حذف المحادثة من عندك؟')) { check(await db.rpc('dm_clear', { p_other: row.to_id })); people(); } }, 'حذف المحادثة')] : null);
  const view = h('div', { className: 'chatx' }, top, !isDm && toolbar ? h('div', { className: 'bar2' }, toolbar) : null, list, form);
  view.style.setProperty('--c', color);
  show(view);
  paint();
  await load();
  const timer = setInterval(() => list.isConnected ? load() : clearInterval(timer), 3000);
};

// ===== المكالمات (WebRTC) =====
const RTC = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
let inCall = false;
const gathered = pc => new Promise(done => {
  const timer = setTimeout(done, 3000);
  pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(timer); done(); } });
});

async function callSession(name, video) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video });
  const pc = new RTCPeerConnection(RTC);
  stream.getTracks().forEach(t => pc.addTrack(t, stream));
  const far = h('video', { className: 'far', autoplay: true, playsInline: true });
  const near = h('video', { className: 'near', autoplay: true, playsInline: true, muted: true, srcObject: stream, hidden: !video });
  const status = h('p', { textContent: 'جاري الاتصال…' });
  const end = h('button', { type: 'button', textContent: '✖', ariaLabel: 'إنهاء المكالمة' });
  const box = h('div', { className: 'call' }, far, near, h('h2', { textContent: name }), status, h('div', { className: 'ctl' }, end));
  document.body.append(box);
  pc.ontrack = e => far.srcObject = e.streams[0];
  pc.onconnectionstatechange = () => {
    status.textContent = { connected: 'متصل', failed: 'تعذر الاتصال على هذه الشبكة، جرب واي فاي', disconnected: 'انقطع الاتصال' }[pc.connectionState] || status.textContent;
  };
  const session = { pc, status, id: null, timer: null, close: async (final = 'ended') => {
    clearInterval(session.timer);
    stream.getTracks().forEach(t => t.stop());
    pc.close();
    box.remove();
    inCall = false;
    if (session.id) await db.from('calls').update({ status: final }).eq('id', session.id).in('status', ['ringing', 'active']);
  } };
  end.onclick = () => session.close();
  return session;
}

async function startCall(to, name, video) {
  if (inCall) return;
  inCall = true;
  try {
    const s = await callSession(name, video);
    await s.pc.setLocalDescription(await s.pc.createOffer());
    await gathered(s.pc);
    s.id = check(await db.from('calls').insert({ to_id: to, video, offer: s.pc.localDescription }).select('id').single()).id;
    await db.from('dms').insert({ to_id: to, body: video ? '📹 مكالمة فيديو' : '📞 مكالمة صوتية' });
    s.status.textContent = 'جاري الرنين… (لازم الطرف التاني فاتح الموقع)';
    const started = Date.now();
    s.timer = setInterval(async () => {
      const { data } = await db.from('calls').select('status,answer').eq('id', s.id).single();
      if (!data) return;
      if (data.answer && !s.pc.currentRemoteDescription) await s.pc.setRemoteDescription(data.answer);
      if (['ended', 'declined', 'missed'].includes(data.status)) s.close();
      else if (data.status === 'ringing' && Date.now() - started > 45000) { s.close('missed'); alert('لم يتم الرد'); }
    }, 2000);
  } catch (e) { inCall = false; alert('تعذر بدء المكالمة. اسمح بالميكروفون والكاميرا'); }
}

async function answerCall(call) {
  try {
    const s = await callSession(call.caller, call.video);
    s.id = call.id;
    await s.pc.setRemoteDescription(call.offer);
    await s.pc.setLocalDescription(await s.pc.createAnswer());
    await gathered(s.pc);
    check(await db.from('calls').update({ answer: s.pc.localDescription, status: 'active' }).eq('id', call.id));
    s.timer = setInterval(async () => {
      const { data } = await db.from('calls').select('status').eq('id', s.id).single();
      if (data && data.status !== 'active') s.close();
    }, 2500);
  } catch { inCall = false; alert('تعذر الرد. اسمح بالميكروفون والكاميرا'); }
}

setInterval(async () => {
  if (!user || inCall || document.hidden) return;
  const { data } = await db.rpc('incoming_call');
  const call = data?.[0];
  if (!call || inCall) return;
  inCall = true;
  navigator.vibrate?.([400, 200, 400]);
  const answer = h('button', { type: 'button', className: 'yes', textContent: '📞', ariaLabel: 'رد' });
  const reject = h('button', { type: 'button', textContent: '✖', ariaLabel: 'رفض' });
  const box = h('div', { className: 'call' }, h('h2', { textContent: call.caller }), h('p', { textContent: call.video ? 'مكالمة فيديو واردة' : 'مكالمة صوتية واردة' }), h('div', { className: 'ctl' }, answer, reject));
  document.body.append(box);
  const expire = setTimeout(() => { box.remove(); inCall = false; }, 40000);
  answer.onclick = () => { clearTimeout(expire); box.remove(); answerCall(call); };
  reject.onclick = async () => { clearTimeout(expire); box.remove(); inCall = false; await db.from('calls').update({ status: 'declined' }).eq('id', call.id); };
}, 4000);

// ===== لوحة الحسابات =====
const EXPENSES = { fuel: 'بنزين العربيات', maintenance: 'صيانة العربيات', rent: 'إيجار', utilities: 'كهرباء ومياه ونت', other: 'مصروفات أخرى' };
async function finance(d, month = today().slice(0, 7), editing = null) {
  const [y, m] = month.split('-').map(Number);
  const sum = check(await db.rpc('finance_summary', { p_month: `${month}-01` }));
  const list = check(await db.from('expenses').select().gte('day', `${month}-01`).lte('day', `${month}-${new Date(y, m, 0).getDate()}`).order('day', { ascending: false }));
  const total = kind => list.filter(x => x.kind === kind).reduce((t, x) => t + Number(x.amount), 0);
  const spent = list.reduce((t, x) => t + Number(x.amount), 0);
  const profit = sum.sales - sum.purchases - sum.salaries - spent;
  const lines = [['المبيعات (تم صرفها)', sum.sales], ['المشتريات (تم استلامها)', sum.purchases], ['المرتبات', sum.salaries],
    ...Object.entries(EXPENSES).map(([k, t]) => [t, total(k)]), ['صافي الشهر (تقريبي)', profit]].map(([a, b]) => [a, `${(+b).toFixed(2)} ج.م`]);
  const cars = [...new Set(list.map(x => x.vehicle).filter(Boolean))].map(v => {
    const of = kind => list.filter(x => x.vehicle === v && x.kind === kind).reduce((t, x) => t + Number(x.amount), 0);
    const liters = list.filter(x => x.vehicle === v).reduce((t, x) => t + Number(x.liters || 0), 0);
    return [v, liters, of('fuel').toFixed(2), of('maintenance').toFixed(2), (of('fuel') + of('maintenance')).toFixed(2)];
  });
  const old = list.find(x => x.id === editing) || {};
  const day = h('input', { type: 'date', required: true, value: old.day || today() });
  const kind = h('select', {}, Object.entries(EXPENSES).map(([value, textContent]) => h('option', { value, textContent, selected: value === old.kind })));
  const amount = h('input', { type: 'number', min: '0.01', step: 'any', required: true, placeholder: 'المبلغ', value: old.amount || '' });
  const vehicle = h('input', { placeholder: 'رقم العربية', value: old.vehicle || '' });
  const liters = h('input', { type: 'number', min: 0, step: 'any', placeholder: 'اللترات (للبنزين)', value: old.liters || '' });
  const note = h('input', { placeholder: 'البيان', value: old.note || '' });
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    e.submitter.disabled = true;
    check(await db.from('expenses').upsert({ ...(old.id && { id: old.id }), day: day.value, kind: kind.value, amount: +amount.value, vehicle: vehicle.value.trim() || null, liters: +liters.value || null, note: note.value }, { defaultToNull: false }));
    finance(d, month);
  } }, day, kind, amount, vehicle, liters, note, h('button', { className: 'main', textContent: old.id ? 'حفظ التعديل' : 'تسجيل المصروف' }));
  const picker = h('input', { type: 'month', value: month, onchange: () => picker.value && finance(d, picker.value) });
  const exportCsv = () => {
    const csv = [...lines, [], ...list.map(x => [x.day, EXPENSES[x.kind], x.amount, x.vehicle || '', x.note || ''])]
      .map(r => r.map(v => `"${String(v).replace(/^[=+@]/, "'$&").replaceAll('"', '""')}"`).join(',')).join('\r\n');
    h('a', { href: URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })), download: `finance-${month}.csv` }).click();
  };
  screen(d, '📊 لوحة الحسابات', () => department(d), picker,
    grid(['البند', 'القيمة'], lines),
    h('p', { textContent: `المرتبات: ${sum.saved} من ${sum.employees} محفوظين من كشف المرتبات، والباقي بالراتب الأساسي` }),
    h('div', { className: 'box' }, h('h3', { textContent: 'مصروف جديد' }), form),
    h('h3', { textContent: 'تكلفة كل عربية' }), grid(['العربية', 'لترات', 'بنزين', 'صيانة', 'الإجمالي'], cars),
    h('h3', { textContent: 'سجل المصروفات' }), grid(['التاريخ', 'النوع', 'المبلغ', 'العربية', 'البيان', ''], list.map(x =>
      [x.day, EXPENSES[x.kind], x.amount, x.vehicle || '', x.note || '', h('div', {}, button('✏', () => finance(d, month, x.id)), ' ',
        button('🗑', async () => { if (confirm('حذف المصروف؟')) { check(await db.from('expenses').delete().eq('id', x.id)); finance(d, month); } }))])),
    button('⬇ تصدير Excel', exportCsv));
}
const departmentBeforeFinance = department;
department = async d => {
  await departmentBeforeFinance(d);
  if (d.id === 'accounting') app.querySelector('.wrap')?.prepend(button('📊 لوحة الحسابات الشاملة', () => finance(d), 'main'));
};

// ===== ترتيب الأيقونات (يُحفظ على هذا الجهاز) =====
const homeBeforeSort = home;
home = async () => {
  await homeBeforeSort();
  const page = app.querySelector('.wrap');
  if (!page) return;
  const tiles = () => [...page.querySelectorAll(':scope > .tile')];
  const key = t => t.querySelector('.lbl').textContent;
  let order = [];
  try { order = JSON.parse(localStorage.getItem('order')) || []; } catch {}
  const rank = t => { const n = order.indexOf(key(t)); return n < 0 ? 999 : n; };
  page.append(...tiles().sort((a, b) => rank(a) - rank(b)));
  let pick = null;
  page.addEventListener('click', e => {
    const tile = e.target.closest('.tile');
    if (!page.classList.contains('sorting') || !tile) return;
    e.stopPropagation();
    if (!pick) { pick = tile; tile.classList.add('pick'); return; }
    const marker = document.createComment('');
    pick.replaceWith(marker);
    tile.replaceWith(pick);
    marker.replaceWith(tile);
    pick.classList.remove('pick');
    pick = null;
    try { localStorage.setItem('order', JSON.stringify(tiles().map(key))); } catch {}
  }, true);
  const toggle = button('↕ ترتيب', () => {
    const on = page.classList.toggle('sorting');
    toggle.textContent = on ? '✔ تم' : '↕ ترتيب';
  });
  app.querySelector('header > div')?.prepend(toggle, ' ');
};
