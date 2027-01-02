var $ = function (s) { return document.querySelector(s); };
var demo = !API_URL, view = null, tab = 'shop';
var STATUS = { new: 'Diterima', progress: 'Sedang dibuat', done: 'Siap', cancelled: 'Dibatalkan' };
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
function rm(n) { return 'RM' + Number(n || 0).toFixed(2); }
function today() { return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }); }
function toast(m) { var e = $('#toast'); e.textContent = m; e.style.display = 'block'; setTimeout(function () { e.style.display = 'none'; }, 4000); }
function food(n) { return /cookie|tart/i.test(n) ? '🍪' : /puff|cake|kek/i.test(n) ? '🧁' : /popia|dough|frozen/i.test(n) ? '🥟' : '🍰'; }
function field(label, name, type, val, extra) { return '<label>' + label + '<input name="' + name + '" type="' + type + '" value="' + esc(val) + '" ' + (extra || '') + '></label>'; }

// Demo: telefon 0100000000, PIN 1234
function demoCall(action, d) {
  var db = JSON.parse(localStorage.demo || 'null') || { products: [], orders: [], payments: [], expenses: [], quotations: [], proofs: [] };
  db.agents = db.agents || []; db.proofs = db.proofs || [];
  if (!db.products.length) applyAction(db, 'saveProduct', { name: 'Mini Creampuff', price: 28, agentPrice: 24, commission: 1, stock: '' }, today());
  if (!db.agents.length) applyAction(db, 'saveAgent', { name: 'Agent Demo', phone: '0100000000', rate: 5, pinHash: 'demo1234' }, today());
  var a = db.agents[0], r = {};
  if (action === 'agentLogin') {
    a = db.agents.filter(function (x) { return phoneKey(x.phone) === phoneKey(d.phone) && x.pinHash === 'demo' + d.pin; })[0];
    if (!a) throw new Error('Telefon atau PIN salah');
    r.token = a.id;
  } else {
    a = db.agents.filter(function (x) { return x.id === localStorage.agentToken; })[0];
    if (!a) throw new Error('AUTH');
    if (action === 'agentOrder') agentOrder(db, a, d, today());
    if (action === 'agentProof') db.proofs.push({ id: newId(), orderId: d.id, url: '#', date: today() });
    r.view = agentView(db, a);
  }
  localStorage.demo = JSON.stringify(db);
  return r;
}
async function call(action, data) {
  if (demo) return demoCall(action, data);
  var r = await (await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ action: action, data: data, token: localStorage.agentToken }) })).json();
  if (!r.ok) throw new Error(r.error);
  return r;
}
function login() {
  view = null;
  $('#view').innerHTML = '<form data-f="login" class="card"><h2>Log masuk agent</h2>' + field('No. telefon', 'phone', 'tel', '', 'required autocomplete="username"') +
    field('PIN', 'pin', 'password', '', 'required inputmode="numeric" autocomplete="current-password"') + '<button class="pri">Masuk</button></form>';
}
function render() {
  if (!view) return login();
  if (tab === 'shop') {
    $('#view').innerHTML = '<p>Hai ' + esc(view.name) + '</p>' + catChips() + '<form data-f="order">' + view.products.map(function (p) {
      return '<div class="card row" data-c="' + esc(p.category || '') + '">' + (p.image ? '<img class="photo" alt="" src="' + esc(p.image) + '">' : '') + '<div style="flex:1"><b>' + (p.image ? '' : food(p.name) + ' ') + esc(p.name) + '</b><br>' + rm(p.price) + ' <small>harga agent</small><br><small>Jual ' + rm(p.retail) + ' • untung ' + rm(p.retail - p.price) + '</small></div>' +
        (p.soldOut ? '<span class="tag unpaid">Habis</span>' : '<input style="width:80px" type="number" min="0" step="1" inputmode="numeric" placeholder="0" data-item="' + p.id + '" data-price="' + p.price + '">') + '</div>';
    }).join('') + '<p class="big" id="sum">Jumlah: RM0.00</p>' + field('Nama customer', 'customer', 'text', '', 'required') + field('Telefon customer', 'phone', 'tel', '') +
      field('Tarikh', 'date', 'date', '', 'required min="' + today() + '"') + field('Masa', 'time', 'time', '') +
      '<select name="method"><option value="pickup">Ambil sendiri</option><option value="delivery">Hantar (caj akan disahkan)</option></select>' +
      field('Alamat (untuk hantar)', 'address', 'text', '') + field('Nota', 'notes', 'text', '') + '<button class="pri">Hantar order</button></form>';
    return;
  }
  var canPay = view.orders.some(function (o) { return o.confirmed !== false && o.status !== 'cancelled' && o.total > o.paid; });
  $('#view').innerHTML =     (canPay && SHOP.payment ? '<p>' + esc(SHOP.payment) + '</p>' : '') + (canPay && SHOP.qr ? '<img src="' + esc(SHOP.qr) + '" alt="QR bayaran" style="max-width:100%">' : '') +
    (view.orders.map(function (o) {
      var bal = Math.round((o.total - o.paid) * 100) / 100;
      return '<div class="card"><div class="row"><b>' + esc(o.customer) + '</b><b>' + rm(o.total) + '</b></div><small>' + esc(o.no) + ' • ' + esc(o.date) + '</small><div>' +
        o.items.map(function (i) { return i.qty + '× ' + esc(i.name); }).join(', ') + '</div><span class="tag">' + (o.confirmed === false && o.status !== 'cancelled' ? '⏳ Menunggu pengesahan' : STATUS[o.status]) + '</span> ' +
        (o.status === 'cancelled' || o.confirmed === false ? '' : '<span class="tag ' + (bal > 0 ? 'unpaid">Baki ' + rm(bal) : 'paid">Dah bayar') + '</span>') +
        (o.confirmed !== false && bal > 0 && o.status !== 'cancelled' ? '<label>Upload bukti bayaran<input type="file" accept="image/*" data-proof="' + o.id + '"></label>' + (o.proofs ? '<span class="tag paid">Bukti dah diterima</span>' : '') : '') + '</div>';
    }).join('') || '<div class="card">Belum ada jualan.</div>');
}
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
  try { await fn(); } catch (e) {
    if (e.message === 'AUTH') { delete localStorage.agentToken; login(); } else toast(e.message);
  }
  busy = false; document.body.style.opacity = 1;
}
async function refresh() { view = (await call('agentList', {})).view; render(); }
document.addEventListener('click', function (e) {
  var k = e.target.dataset.tab;
  if (k === 'out') { delete localStorage.agentToken; login(); }
  else if (k && localStorage.agentToken) { tab = k; run(refresh); }
});
document.addEventListener('input', function (e) {
  if (!e.target.dataset.item) return;
  $('#sum').textContent = 'Jumlah: ' + rm([].reduce.call(document.querySelectorAll('[data-item]'), function (t, i) { return t + i.dataset.price * (Number(i.value) || 0); }, 0));
});
document.addEventListener('submit', function (e) {
  e.preventDefault();
  var f = e.target, d = Object.fromEntries(new FormData(f));
  d.items = [].slice.call(f.querySelectorAll('[data-item]')).filter(function (i) { return Number(i.value) > 0; }).map(function (i) { return { productId: i.dataset.item, qty: Number(i.value) }; });
  run(async function () {
    if (f.dataset.f === 'login') { localStorage.agentToken = (await call('agentLogin', d)).token; tab = 'shop'; return refresh(); }
    view = (await call('agentOrder', d)).view; tab = 'mine'; render(); toast('Order dihantar');
  });
});
document.addEventListener('change', function (e) {
  var id = e.target.dataset.proof, file = id && e.target.files[0];
  if (file) run(async function () { view = (await call('agentProof', { id: id, image: await shrink(file) })).view; render(); toast('Bukti dihantar'); });
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
if (localStorage.agentToken) run(refresh); else login();
