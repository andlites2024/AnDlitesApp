var $ = function (s) { return document.querySelector(s); };
var demo = !API_URL, products = [], current = null, phone = '';
var STATUS = { new: 'Diterima', progress: 'Sedang dibuat', done: 'Siap', cancelled: 'Dibatalkan' };
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
function rm(n) { return 'RM' + Number(n || 0).toFixed(2); }
function today() { return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }); }
function toast(m) { var e = $('#toast'); e.textContent = m; e.style.display = 'block'; setTimeout(function () { e.style.display = 'none'; }, 4000); }

function demoCall(action, d) {
  var db = JSON.parse(localStorage.demo || 'null');
  if (!db) {
    db = { products: [], orders: [], payments: [], expenses: [], quotations: [], proofs: [] };
    [['Mini Creampuff',28],['Baby Corndough Frozen',15],['Tart Nenas / Cookies Raya',25]].forEach(function (p) { applyAction(db, 'saveProduct', { name: p[0], price: p[1], stock: '' }, today()); });
  }
  db.proofs = db.proofs || [];
  var r = {};
  if (action === 'catalogue') r.products = catalogue(db);
  else {
    var o = action === 'placeOrder' ? placeOrder(db, d, today()) : findMine(db, d);
    if (action === 'proof') db.proofs.push({ id: newId(), orderId: o.id, url: '#', date: today() });
    r.order = myOrder(db, o);
  }
  localStorage.demo = JSON.stringify(db);
  return r;
}
async function call(action, data) {
  if (demo) return demoCall(action, data);
  var r = await (await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ action: action, data: data }) })).json();
  // Skrip lama tak kenal tindakan customer dan akan balas AUTH
  if (!r.ok) throw new Error(r.error === 'AUTH' ? 'Kedai belum sedia. Cuba lagi nanti.' : r.error);
  return r;
}
function food(n) { return /cookie|tart/i.test(n) ? '🍪' : /puff|cake|kek/i.test(n) ? '🧁' : /popia|dough|frozen/i.test(n) ? '🥟' : '🍰'; }
function field(label, name, type, val, extra) { return '<label>' + label + '<input name="' + name + '" type="' + type + '" value="' + esc(val) + '" ' + (extra || '') + '></label>'; }

function shop() {
  $('#view').innerHTML = '<div class="hero card"><img class="logo" src="icon-192.png" alt=""><div class="brand">' + esc(SHOP.name) + '</div><small>' + esc(SHOP.tagline) + ' ✨</small></div>' + catChips() + '<form data-f="order">' + (products.length ? products.map(function (p) {
    return '<div class="card row" data-c="' + esc(p.category || '') + '">' + (p.image ? '<img class="photo" alt="" src="' + esc(p.image) + '">' : '') + '<div style="flex:1"><b>' + (p.image ? '' : food(p.name) + ' ') + esc(p.name) + '</b><br>' + rm(p.price) + '</div>' +
      (p.soldOut ? '<span class="tag unpaid">Habis</span>' : '<input style="width:80px" type="number" min="0" max="50" step="1" inputmode="numeric" placeholder="0" data-item="' + p.id + '" data-price="' + p.price + '">') + '</div>';
  }).join('') : '<div class="card">Belum ada produk.</div>') +
    '<p class="big" id="sum">Jumlah: RM0.00</p>' + field('Nama', 'customer', 'text', '', 'required autocomplete="name"') + field('No. telefon', 'phone', 'tel', '', 'required autocomplete="tel"') +
    field('Tarikh nak ambil / hantar', 'date', 'date', '', 'required min="' + today() + '"') + field('Masa', 'time', 'time', '') +
    '<select name="method"><option value="pickup">Ambil sendiri</option><option value="delivery">Hantar (caj akan disahkan)</option></select>' +
    field('Alamat (untuk hantar)', 'address', 'text', '') + field('Nota', 'notes', 'text', '') + '<button class="pri">Hantar order</button></form>';
}
function trackForm() {
  $('#view').innerHTML = '<form data-f="track" class="card">' + field('No. order', 'no', 'text', localStorage.lastNo || '', 'required placeholder="INV-101"') +
    field('No. telefon', 'phone', 'tel', localStorage.lastPhone || '', 'required') + '<button class="pri">Semak</button></form>';
}
function showOrder(o) {
  current = o;
  var bal = Math.round((o.total - o.paid) * 100) / 100;
  var row = function (k, v) { return '<tr><td>' + k + '</td><td>' + v + '</td></tr>'; };
  $('#view').innerHTML = '<div class="card"><h2>' + (o.status !== 'cancelled' && bal <= 0 ? 'Resit' : 'Order') + ' ' + esc(o.no) + '</h2><p>' + esc(o.customer) + '<br>' + esc(o.date) + ' ' + esc(o.time) + ' • ' + (o.method === 'delivery' ? 'Hantar' : 'Ambil sendiri') + '<br><span class="tag">' + (o.confirmed === false && o.status !== 'cancelled' ? '⏳ Menunggu pengesahan' : STATUS[o.status]) + '</span></p>' +
    '<table>' + o.items.map(function (i) { return row(i.qty + '× ' + esc(i.name), rm(i.qty * i.price)); }).join('') + (o.deliveryFee ? row('Caj hantar', rm(o.deliveryFee)) : '') +
    row('<b>Jumlah</b>', '<b>' + rm(o.total) + '</b>') + row('Dah bayar', rm(o.paid)) + row('<b>Baki</b>', '<b>' + rm(bal) + '</b>') + '</table></div>' +
    '<p><small>Simpan no. order ni untuk semak status.</small></p>' +
    (o.confirmed === false && o.status !== 'cancelled' ? '<div class="card">Order dah dihantar. Bayaran akan dibuka lepas kedai sahkan. Semak semula kat <b>Semak order</b>.</div>' : '') +
    (o.confirmed !== false && bal > 0 && o.status !== 'cancelled' ? '<div class="card">' + (SHOP.payment ? '<p>' + esc(SHOP.payment) + '</p>' : '') + (SHOP.qr ? '<img src="' + esc(SHOP.qr) + '" alt="QR bayaran" style="max-width:100%">' : '') +
      '<label>Upload bukti bayaran<input type="file" accept="image/*" id="proof"></label>' + (o.proofs ? '<span class="tag paid">Bukti dah diterima, menunggu pengesahan</span>' : '') + '</div>' : '') +
    '<button data-print>Cetak / PDF</button>';
  scrollTo(0, 0);
}
// Kecilkan gambar sebelum hantar
async function shrink(file) {
  var img = await createImageBitmap(file), k = Math.min(1, 1200 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = img.width * k; c.height = img.height * k;
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.7);
}
var busy = false;
async function run(fn) {
  if (busy) return;
  busy = true; document.body.style.opacity = .6;
  try { await fn(); } catch (e) { toast(e.message); }
  busy = false; document.body.style.opacity = 1;
}
async function openShop() { products = (await call('catalogue', {})).products; shop(); }
document.addEventListener('click', function (e) {
  if (e.target.dataset.tab === 'shop') run(openShop);
  if (e.target.dataset.tab === 'track') trackForm();
  if (e.target.hasAttribute('data-print')) window.print();
});
document.addEventListener('input', function (e) {
  if (!e.target.dataset.item) return;
  var s = [].reduce.call(document.querySelectorAll('[data-item]'), function (t, i) { return t + i.dataset.price * (Number(i.value) || 0); }, 0);
  $('#sum').textContent = 'Jumlah: ' + rm(s);
});
document.addEventListener('submit', function (e) {
  e.preventDefault();
  var f = e.target, d = Object.fromEntries(new FormData(f));
  d.items = [].slice.call(f.querySelectorAll('[data-item]')).filter(function (i) { return Number(i.value) > 0; }).map(function (i) { return { productId: i.dataset.item, qty: Number(i.value) }; });
  run(async function () {
    var o = (await call(f.dataset.f === 'order' ? 'placeOrder' : 'track', d)).order;
    phone = localStorage.lastPhone = d.phone; localStorage.lastNo = o.no;
    showOrder(o);
  });
});
document.addEventListener('change', function (e) {
  if (e.target.id !== 'proof' || !e.target.files[0]) return;
  var file = e.target.files[0];
  run(async function () {
    showOrder((await call('proof', { no: current.no, phone: phone, image: await shrink(file) })).order);
    toast('Bukti dihantar');
  });
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
run(openShop);
