// الشحن والتوصيل، وصور منتجات المتجر
const SHIP = { ready: '📦 جاهزة للشحن', onway: '🚚 في الطريق', delivered: '✅ تم التوصيل' };
async function shipments(d) {
  const list = check(await db.rpc('shipments_list'));
  const when = v => v ? new Date(v).toLocaleString('ar-EG') : '—';
  const view = path => path ? button('🖼 الصورة', async e => {
    const { signedUrl } = check(await db.storage.from('ships').createSignedUrl(path, 600));
    e.currentTarget.replaceWith(h('a', { href: signedUrl, target: '_blank', rel: 'noopener', textContent: 'فتح الصورة' }));
  }) : '—';
  const card = s => {
    const driver = h('input', { placeholder: 'اسم السائق', value: s.driver || '' });
    const vehicle = h('input', { placeholder: 'رقم العربية', value: s.vehicle || '' });
    const photo = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true });
    const camera = button('📷 فتح الكاميرا وتصوير العربية', () => photo.click());
    photo.onchange = () => { if (photo.files[0]) camera.textContent = '✅ تم التصوير (اضغط لإعادة التصوير)'; };
    const receiver = h('input', { placeholder: 'اسم المستلم' });
    const move = async (status, extra = {}) => {
      const { error } = await db.rpc('ship_update', { p_id: s.id, p_status: status, p_driver: driver.value, p_vehicle: vehicle.value,
        p_photo: extra.photo ?? null, p_receiver: receiver.value, p_location: extra.location ?? null });
      if (error) return alert(error.message);
      shipments(d); 
    };
    const leave = async () => {
      if (!driver.value.trim() || !vehicle.value.trim() || !photo.files[0]) return alert('اكتب اسم السائق ورقم العربية، وصوّر العربية بالشحنة');
      const path = `s/${crypto.randomUUID()}.jpg`;
      check(await db.storage.from('ships').upload(path, await shrink(photo.files[0]), { contentType: 'image/jpeg' }));
      await move('onway', { photo: path });
    };
    const deliver = () => {
      if (!receiver.value.trim()) return alert('اكتب اسم المستلم');
      navigator.geolocation.getCurrentPosition(p => move('delivered', { location: `https://maps.google.com/?q=${p.coords.latitude},${p.coords.longitude}` }),
        () => move('delivered'), { timeout: 8000 });
    };
    return h('div', { className: 'box' }, h('h3', { textContent: `أمر بيع #${s.order_id} · ${s.partner}` }),
      h('p', { textContent: `${SHIP[s.status]} · ${s.items}` }),
      s.status === 'ready' ? [driver, vehicle, camera, photo, button('خرجت للتوصيل', leave, 'main')]
        : [h('p', { textContent: `السائق: ${s.driver} · العربية: ${s.vehicle || '—'}` }), view(s.photo), receiver, button('✅ تم توصيل الشحنة', deliver, 'main')]);
  };
  show(header('🚚 الشحنات', true), h('div', { className: 'wrap' }, button('رجوع', () => department(d)),
    list.filter(s => s.status !== 'delivered').map(card),
    h('h3', { textContent: 'سجل الشحنات' }),
    grid(['أمر', 'العميل', 'الأصناف', 'السائق', 'العربية', 'الحالة', 'خرجت', 'وصلت', 'المستلم', 'صورة', 'الموقع'],
      list.map(s => [s.order_id, s.partner, s.items, s.driver || '—', s.vehicle || '—', SHIP[s.status], when(s.shipped_at), when(s.delivered_at), s.receiver || '—', view(s.photo),
        s.location ? h('a', { href: s.location, target: '_blank', rel: 'noopener', textContent: 'خريطة' }) : '—']))));
}

const picture = path => path ? h('img', { src: `${CONFIG.url}/storage/v1/object/public/products/${path}`, loading: 'lazy', alt: '' }) : null;
async function uploadPicture(file) {
  const path = `p/${crypto.randomUUID()}.jpg`;
  check(await db.storage.from('products').upload(path, await shrink(file), { contentType: 'image/jpeg' }));
  return path;
}

shop = async () => {
  const products = check(await db.rpc('store_products'));
  const total = h('button', { className: 'main', type: 'button', style: 'width:100%;margin-top:12px' });
  const paint = () => {
    const sum = products.reduce((t, p) => t + p.price * (cart.get(p.id) || 0), 0);
    total.textContent = `إتمام الطلب: ${money(sum)}`;
    total.hidden = !sum;
  };
  total.onclick = () => contact([...cart].map(([item_id, qty]) => ({ item_id, qty })));
  guestPage('🛍️ المتجر', storeHome,
    products.length ? null : h('p', { textContent: 'المنتجات هتظهر هنا قريباً' }),
    h('div', { className: 'products' }, products.map(p => h('div', { className: 'box' }, picture(p.image),
      h('strong', { textContent: p.name }), h('p', { textContent: money(p.price) }),
      h('input', { type: 'number', min: 0, max: 100000, placeholder: 'الكمية', value: cart.get(p.id) || '', style: 'width:100%',
        oninput: e => { +e.target.value > 0 ? cart.set(p.id, +e.target.value) : cart.delete(p.id); paint(); } })))), total);
  paint();
};

storeAdmin = async d => {
  const items = check(await db.rpc('store_admin'));
  const name = h('input', { placeholder: 'اسم المنتج', required: true });
  const price = h('input', { type: 'number', min: '0.01', step: 'any', placeholder: 'السعر', required: true });
  const file = h('input', { type: 'file', accept: 'image/*', required: true });
  const add = h('form', { onsubmit: async e => {
    e.preventDefault();
    e.submitter.disabled = true;
    check(await db.rpc('add_store_product', { p_name: name.value, p_price: +price.value, p_image: await uploadPicture(file.files[0]) }));
    storeAdmin(d);
  } }, name, price, file, h('button', { className: 'main', textContent: 'إضافة للمتجر' }));
  show(header('🛍️ منتجات المتجر', true), h('div', { className: 'wrap' }, button('رجوع', () => department(d)),
    h('div', { className: 'box' }, add),
    h('div', { className: 'products' }, items.map(i => {
      const cost = h('input', { type: 'number', min: 0, step: 'any', value: i.price, style: 'width:100%' });
      const visible = h('input', { type: 'checkbox', checked: i.in_store });
      const photo = h('input', { type: 'file', accept: 'image/*', style: 'width:100%' });
      cost.onchange = visible.onchange = async () => check(await db.rpc('set_store', { p_item: i.id, p_price: +cost.value || 0, p_show: visible.checked }));
      photo.onchange = async () => {
        check(await db.rpc('set_image', { p_item: i.id, p_image: await uploadPicture(photo.files[0]) }));
        storeAdmin(d);
      };
      return h('div', { className: 'box' }, picture(i.image), h('strong', { textContent: i.name }), cost,
        h('label', {}, visible, ' يظهر للعملاء'), photo);
    }))));
};
