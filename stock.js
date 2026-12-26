// تعديل وحذف الأصناف، وفيديو منتجات المتجر
function editItem(i, back) {
  const field = (value, label, type = 'text') => h('input', { value, type, step: 'any', placeholder: label, title: label, required: true });
  const code = field(i.code, 'كود الصنف'), name = field(i.name, 'اسم الصنف'), unit = field(i.unit, 'الوحدة'), min = field(i.reorder_level, 'حد إعادة الطلب', 'number');
  show(header('✏ تعديل الصنف', true), h('div', { className: 'wrap' }, button('رجوع', back),
    h('div', { className: 'box' }, h('form', { onsubmit: async e => {
      e.preventDefault();
      check(await db.from('items').update({ code: code.value.trim(), name: name.value.trim(), unit: unit.value.trim(), reorder_level: +min.value || 0 }).eq('id', i.id));
      back();
    } }, code, name, unit, min, h('button', { className: 'main', textContent: 'حفظ التعديل' })))));
}

const itemsBeforeEdit = itemsView;
itemsView = async (d, cat) => {
  await itemsBeforeEdit(d, cat);
  const items = check(await db.rpc('inventory')).filter(i => i.category === balanceTab);
  const back = () => itemsView(d, balanceTab);
  app.querySelector('.wrap thead tr')?.prepend(h('th', { textContent: 'إجراء' }));
  app.querySelectorAll('.wrap tbody tr').forEach((tr, n) => {
    const i = items[n];
    if (i) tr.prepend(h('td', {}, button('✏', () => editItem(i, back)), ' ', button('🗑', async () => {
      if (!confirm(`حذف الصنف ${i.name}؟`)) return;
      check(await db.rpc('delete_item', { p_item: i.id }));
      back();
    })));
  });
};

const videoUrl = path => `${CONFIG.url}/storage/v1/object/public/products/${path}`;
const player = path => h('video', { src: videoUrl(path), controls: true, playsInline: true, preload: 'metadata', style: 'width:100%;border-radius:12px;margin-bottom:8px' });

const adminBeforeVideo = storeAdmin;
storeAdmin = async d => {
  await adminBeforeVideo(d);
  const items = check(await db.rpc('store_admin'));
  app.querySelectorAll('.products > .box').forEach((card, n) => {
    const i = items[n];
    const file = h('input', { type: 'file', accept: 'video/*', style: 'width:100%' });
    file.onchange = async () => {
      const f = file.files[0];
      if (!f) return;
      if (!['video/mp4', 'video/webm', 'video/quicktime'].includes(f.type) || f.size > 20 * 1024 * 1024)
        return alert('الفيديو لازم MP4 وأقل من 20 ميجا (حوالي 10 ثواني)');
      file.disabled = true;
      const path = `v/${crypto.randomUUID()}.${f.type.split('/')[1]}`;
      check(await db.storage.from('products').upload(path, f, { contentType: f.type }));
      check(await db.rpc('set_video', { p_item: i.id, p_video: path }));
      storeAdmin(d);
    };
    card.append(i.video ? player(i.video) : '', h('small', { textContent: '🎥 فيديو المنتج' }), file);
  });
};

const shopBeforeVideo = shop;
shop = async () => {
  await shopBeforeVideo();
  const products = check(await db.rpc('store_products'));
  app.querySelectorAll('.products > .box').forEach((card, n) => {
    if (products[n]?.video) card.querySelector('strong').before(player(products[n].video));
  });
};
