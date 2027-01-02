var ICON = { home:'🏠', counter:'🛒', orders:'📦', calendar:'📅', follow:'💬', payments:'💳', catalogue:'🍰', quotes:'📝', stock:'🧺', expenses:'💸', agents:'🧑‍🍳' };
var $ = function (s) { return document.querySelector(s); };
var lang = localStorage.lang || 'bm', page = 'home', filter = 'all', db = null;
var demo = !API_URL;
var cart = {}, calMonth = '', calDay = '';
var T = {
  counter:['Kaunter','Counter'],category:['Kategori','Category'],
  home:['Utama','Home'],orders:['Order','Orders'],calendar:['Kalendar','Calendar'],follow:['Follow-up','Follow-ups'],payments:['Bayaran','Payments'],
  catalogue:['Katalog','Catalogue'],quotes:['Sebut Harga','Quotations'],stock:['Stok','Stock'],expenses:['Belanja','Expenses'],newOrder:['Order baru','New order'],
  in:['Duit masuk','Money in'],out:['Duit keluar','Money out'],net:['Tunai bersih','Net cash'],due:['Baki nak kutip','Still to collect'],
  week:['Order 7 hari akan datang','Next 7 days'],empty:['Tiada rekod lagi','Nothing here yet'],all:['Semua','All'],new:['Baru','New'],progress:['Sedang dibuat','In progress'],
  done:['Siap','Completed'],cancelled:['Batal','Cancelled'],unpaid:['Belum bayar','Unpaid'],paid:['Dah bayar','Paid'],late:['Lewat','Late'],
  pickup:['Ambil sendiri','Pickup'],delivery:['Hantar','Delivery'],save:['Simpan','Save'],close:['Tutup','Close'],balance:['Baki','Balance'],
  name:['Nama','Name'],phone:['No. telefon','Phone'],address:['Alamat','Address'],date:['Tarikh','Date'],time:['Masa','Time'],fee:['Caj hantar (RM)','Delivery fee (RM)'],
  notes:['Nota','Notes'],qty:['Kuantiti','Quantity'],price:['Harga jual (RM)','Selling price (RM)'],cost:['Harga kos / modal (RM)','Cost price (RM)'],profit:['Untung (anggaran)','Profit (estimate)'],photo:['Gambar produk','Product photo'],agentPrice:['Harga agent (RM)','Agent price (RM)'],
  stockQty:['Stok (kosong = buat ikut order)','Stock (blank = made to order)'],addProduct:['Tambah produk','Add product'],addExpense:['Tambah belanja','Add expense'],
  addQuote:['Buat sebut harga','New quotation'],addPay:['Rekod bayaran','Record payment'],amount:['Jumlah (RM)','Amount (RM)'],receipt:['Resit','Receipt'],
  invoice:['Invois','Invoice'],print:['Cetak / PDF','Print / PDF'],detail:['Butiran','Description'],total:['Jumlah','Total'],status:['Status','Status'],
  agents:['Agent','Agents'],addAgent:['Tambah agent','Add agent'],commission:['Komisen agent seunit (RM)','Agent commission per unit (RM)'],newPin:['PIN 4 digit (kosong = kekal)','4-digit PIN (blank = keep)'],payCom:['Bayar komisen','Pay commission'],
  quest:['Misi Dapur Comel Minggu Ni','This Week\'s Cute Kitchen Quest'],cash:['Aliran tunai','Cash flow'],see:['Butiran →','See details →'],monthly:['Masuk - keluar bulan ni','In - out this month'],soon:['perlu dikutip dalam 7 hari','due within 7 days'],sync:['Disegerakkan','Synced'],
  login:['Masuk','Log in'],logout:['Log keluar','Log out'],made:['Ikut order','Made to order'],active:['Dijual','On sale'],thanks:['Terima kasih!','Thank you!']
};
function t(k) { return T[k] ? T[k][lang === 'bm' ? 0 : 1] : k; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
function rm(n) { return 'RM' + Number(n || 0).toFixed(2); }
function ymd(d) { return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }); }
function today() { return ymd(new Date()); }
function nice(s) { return new Date(s + 'T12:00:00+08:00').toLocaleDateString(lang === 'bm' ? 'ms-MY' : 'en-MY', { weekday: 'short', day: 'numeric', month: 'short' }); }
function paid(o) { return db.payments.reduce(function (s, p) { return p.orderId === o.id ? s + Number(p.amount) : s; }, 0); }
function bal(o) { return Math.round((o.total - paid(o)) * 100) / 100; }
// Untung = jualan tolak modal dan komisen (caj hantar tak dikira)
function profit(o) {
  return o.items.reduce(function (s, i) {
    var p = db.products.filter(function (x) { return x.id === i.productId; })[0];
    var cost = i.cost === undefined ? Number((p || {}).cost || 0) : i.cost;
    return s + i.qty * (i.price - cost);
  }, 0) - Number(o.commission || 0);
}
function wait(o) { return o.confirmed === 'no' && o.status !== 'cancelled'; }
function live() { return db.orders.filter(function (o) { return o.status !== 'cancelled'; }).sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); }); }
function toast(m) { var e = $('#toast'); e.textContent = m; e.style.display = 'block'; setTimeout(function () { e.style.display = 'none'; }, 3000); }
function wa(phone, msg) { var n = String(phone).replace(/\D/g, ''); if (n[0] === '0') n = '6' + n; return 'https://wa.me/' + n + '?text=' + encodeURIComponent(msg); }

function demoDb() {
  var d = { products: [], orders: [], payments: [], expenses: [], quotations: [], proofs: [], agents: [] };
  [['Mini Creampuff',28],['Baby Corndough Frozen',15],['Tart Nenas / Cookies Raya',25]].forEach(function (p) { applyAction(d, 'saveProduct', { name: p[0], price: p[1], stock: '' }, today()); });
  ['Cik Pharsa','Puan Lylia','Pak Zilong'].forEach(function (n, i) {
    applyAction(d, 'addOrder', { customer: n, phone: '0100000000', date: ymd(new Date(Date.now() + i * 86400000)), time: '10:00', items: [{ productId: d.products[i].id, qty: 2 }] }, today());
  });
  applyAction(d, 'addPayment', { orderId: d.orders[0].id, amount: d.orders[0].total }, today());
  return d;
}
async function api(action, data) {
  if (demo) {
    var copy = JSON.parse(localStorage.demo || 'null') || demoDb();
    copy.proofs = copy.proofs || []; copy.agents = copy.agents || [];
    if (action === 'saveAgent') data.pinHash = data.pin ? 'demo' + data.pin : '';
    if (action !== 'list') applyAction(copy, action, data, today());
    localStorage.demo = JSON.stringify(copy); db = copy; return;
  }
  // text/plain elak CORS preflight yang Apps Script tak sokong
  var r = await (await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ action: action, data: data, token: localStorage.token }) })).json();
  if (!r.ok) { if (r.error === 'AUTH') { delete localStorage.token; delete localStorage.cache; showLogin(); } throw new Error(r.error); }
  db = r.db; localStorage.cache = JSON.stringify(db);
}
var busy = false;
async function act(action, data) {
  if (busy) return false;
  busy = true;
  try { await api(action, data); $('#dlg').close(); render(); return true; }
  catch (e) { toast(e.message); return false; }
  finally { busy = false; }
}

function orderCard(o) {
  var b = bal(o), late = o.date < today() && o.status !== 'done' && o.status !== 'cancelled';
  return '<div class="card" data-order="' + o.id + '"><div class="row"><b>' + esc(o.customer) + '</b><b>' + rm(o.total) + '</b></div>' +
    '<small>' + esc(o.no) + ' • ' + nice(o.date) + ' ' + esc(o.time) + '</small><div>' + o.items.map(function (i) { return i.qty + '× ' + esc(i.name); }).join(', ') + '</div>' +
    '<span class="tag ' + o.method + '">' + (o.method === 'delivery' ? '🛵 ' : '🛍️ ') + t(o.method) + '</span> <span class="tag"><em class="dot ' + o.status + '"></em>' + t(o.status) + '</span> ' + (wait(o) ? '<span class="tag unpaid">⏳ Menunggu pengesahan</span> ' : '') + (late ? '<span class="tag unpaid">' + t('late') + '</span> ' : '') +
    ((db.proofs || []).some(function (x) { return x.orderId === o.id; }) && b > 0 ? '<span class="tag">📎 Bukti</span> ' : '') +
    (o.status === 'cancelled' || wait(o) ? '' : '<span class="tag ' + (b > 0 ? 'unpaid">' + t('balance') + ' ' + rm(b) : 'paid">' + t('paid')) + '</span>') + '</div>';
}
function list(a, f) { return a.length ? a.map(f).join('') : '<div class="card">' + t('empty') + '</div>'; }
function addBtn(act, label) { return '<p><button class="pri" data-do="' + act + '">+ ' + t(label) + '</button></p>'; }
function cartItems() { return Object.keys(cart).filter(function (id) { return cart[id] > 0 && db.products.some(function (p) { return p.id === id; }); }).map(function (id) { return { productId: id, qty: cart[id] }; }); }
function cartHtml() {
  var total = 0, rows = cartItems().map(function (i) {
    var p = db.products.filter(function (x) { return x.id === i.productId; })[0]; total += p.price * i.qty;
    return '<div class="row line"><span>' + i.qty + '× ' + esc(p.name) + '</span><b>' + rm(p.price * i.qty) + '</b></div>';
  }).join('');
  return (rows || '<small>Tekan + pada produk</small>') + '<div class="row"><b>' + t('total') + '</b><b class="big">' + rm(total) + '</b></div>';
}
function receiptText(o) {
  return SHOP.name + '\n' + o.no + ' • ' + nice(o.date) + ' ' + o.time + '\n' + o.items.map(function (i) { return i.qty + 'x ' + i.name + ' ' + rm(i.qty * i.price); }).join('\n') +
    (o.deliveryFee ? '\n' + t('fee') + ': ' + rm(o.deliveryFee) : '') + '\n' + t('total') + ': ' + rm(o.total) + '\n' + t('paid') + ': ' + rm(paid(o)) + '\n' + t('balance') + ': ' + rm(bal(o)) + '\n' + t('thanks') + ' ♡';
}
function changeText(o) {
  var ag = agentOf(o);
  return 'Hai ' + (ag ? ag.name : o.customer) + ', order ' + o.no + ' ada perubahan:\n' + o.items.map(function (i) { return i.qty + 'x ' + i.name; }).join('\n') + '\n' + t('total') + ': ' + rm(o.total) + '\nOkey tak?';
}
function payText(o) {
  var ag = agentOf(o), link = new URL(ag ? 'agent.html' : 'order.html', location.href).href;
  return 'Hai ' + (ag ? ag.name : o.customer) + ', order ' + o.no + ' dah disahkan ♡\n' + t('balance') + ': ' + rm(bal(o)) + '\n' + (ag ? 'Buka ' + link + ' > Jualan' : 'Buka ' + link + ' > Semak order (guna no. order & telefon)') + ' untuk bayar dan upload bukti.';
}
async function saveSale(data) {
  var deposit = Number(data.deposit || 0);
  delete data.deposit;
  data.items = cartItems();
  if (busy) return;
  busy = true;
  var made = null;
  try {
    var before = db.orders.map(function (o) { return o.id; });
    await api('addOrder', data);
    made = db.orders.filter(function (o) { return before.indexOf(o.id) < 0 && o.customer === data.customer.trim(); }).pop();
    cart = {};
    if (made && deposit > 0) await api('addPayment', { orderId: made.id, amount: deposit });
  } catch (e) { toast(e.message); }
  busy = false;
  if (made) { render(); showOrder(made.id); }
}
var PAGES = {
  home: function () {
    var m = today().slice(0, 7), sumOf = function (a, fn) { return a.reduce(function (s, x) { return s + Number(fn(x)); }, 0); };
    var month = function (a) { return a.filter(function (x) { return x.date.slice(0, 7) === m; }); };
    var all = live(), pending = all.filter(wait), orders = all.filter(function (o) { return !wait(o); }), sales = sumOf(month(orders), function (o) { return o.total; });
    var active = all.filter(function (o) { return o.status !== 'done'; });
    var due = sumOf(orders, bal), gain = sumOf(month(orders), profit);
    var cashIn = sumOf(month(db.payments), function (x) { return x.amount; }), cashOut = sumOf(month(db.expenses), function (x) { return x.amount; });
    var stat = function (k, v, c) { return '<div class="card stat ' + c + '"><small>' + k + '</small><div class="big">' + v + '</div></div>'; };
    var tomorrow = ymd(new Date(Date.now() + 86400000));
    var notes = active.filter(function (o) { return o.date <= tomorrow; }).map(function (o) { return [(o.date < today() ? 'Lewat: ' : o.date === today() ? 'Hari ini: ' : 'Esok: ') + o.customer + ' (' + o.no + ')', o.time || '-']; })
      .concat(db.products.filter(function (p) { return p.active !== 'no' && p.stock !== '' && Number(p.stock) <= 5; }).map(function (p) { return ['Stok tinggal sikit: ' + p.name, p.stock]; }));
    var months = [4, 3, 2, 1, 0].map(function (n) { var d = new Date(m + '-15T12:00:00+08:00'); d.setMonth(d.getMonth() - n); var key = ymd(d).slice(0, 7);
      return { label: d.toLocaleDateString(lang === 'bm' ? 'ms-MY' : 'en-MY', { month: 'short' }), v: sumOf(orders.filter(function (o) { return o.date.slice(0, 7) === key; }), function (o) { return o.total; }) }; });
    var max = Math.max.apply(null, months.map(function (x) { return x.v; }).concat(1));
    return '<div class="card welcome"><div><h2>Welcome to AnD\'lites! ♡</h2><p>Dapur kecil, impian manis yang besar.</p><button class="pri" data-page="counter">+ ' + t('newOrder') + '</button></div><img src="icon-192.png" alt=""></div>' +
      (pending.length ? '<h2>⏳ Perlu disahkan (' + pending.length + ')</h2>' + pending.map(orderCard).join('') : '') +
      '<div class="stats">' + stat('Jualan bulan ini', rm(sales), 'pink') + stat('Pesanan aktif', active.length, 'yellow') + stat('Belum dibayar', rm(due), 'mint') + stat('Untung anggaran', rm(gain), 'blue') + '</div>' +
      '<div class="cols"><div><h2>Pesanan Terkini</h2>' + list(db.orders.slice(-4).reverse(), orderCard) + '</div><div><h2>Peringatan</h2><div class="card">' +
      (notes.length ? notes.map(function (n) { return '<div class="row line"><span>' + esc(n[0]) + '</span><b>' + esc(n[1]) + '</b></div>'; }).join('') : 'Semua okey ♡') + '</div>' +
      '<h2>Jualan Bulanan</h2><div class="card chart">' + months.map(function (x) { return '<div><small>' + Math.round(x.v) + '</small><span style="height:' + Math.round(x.v / max * 100) + 'px"></span>' + x.label + '</div>'; }).join('') + '</div>' +
      '<h2>' + t('cash') + '</h2><div class="card"><div class="row"><span>' + t('in') + '</span><b class="in">' + rm(cashIn) + '</b></div><div class="row"><span>' + t('out') + '</span><b class="out">' + rm(cashOut) + '</b></div><div class="row"><span>' + t('net') + '</span><b>' + rm(cashIn - cashOut) + '</b></div></div></div></div>';
  },
  counter: function () {
    var items = db.products.filter(function (p) { return p.active !== 'no'; });
    return '<div class="cols"><div>' + catChips() + '<div class="tiles">' + list(items, function (p) {
      return '<div class="card tile" data-c="' + esc(p.category || '') + '">' + (p.image ? '<img class="photo" alt="" src="' + esc(p.image) + '">' : '') + '<b>' + esc(p.name) + '</b><div class="big">' + rm(p.price) + '</div><div class="qty"><button type="button" class="sq" data-minus="' + p.id + '" aria-label="Kurang">−</button><b data-qty="' + p.id + '">' + (cart[p.id] || 0) + '</b><button type="button" class="sq pri" data-plus="' + p.id + '" aria-label="Tambah">+</button></div></div>';
    }) + '</div></div><form data-action="addOrder" id="sale" class="card"><h2>' + t('newOrder') + '</h2><div id="cart">' + cartHtml() + '</div>' +
      field('name', 'customer', 'text', '', 'required') + field('phone', 'phone', 'tel', '') + field('date', 'date', 'date', today(), 'required') + field('time', 'time', 'time', '') +
      '<select name="method"><option value="pickup">' + t('pickup') + '</option><option value="delivery">' + t('delivery') + '</option></select>' + field('address', 'address', 'text', '') +
      field('fee', 'deliveryFee', 'number', '0', 'min="0" step="0.01"') + '<label>Bayaran diterima sekarang (RM)<input name="deposit" type="number" min="0" step="0.01" value="0"></label>' + field('notes', 'notes', 'text', '') + '<button class="pri wide">' + t('save') + '</button></form></div>';
  },
  orders: function () {
    var chips = ['all','new','progress','done','unpaid','cancelled'].map(function (k) { return '<button class="' + (filter === k ? 'pri' : '') + '" data-filter="' + k + '">' + t(k) + '</button>'; }).join('');
    var a = db.orders.filter(function (o) { return filter === 'all' || (filter === 'unpaid' ? o.status !== 'cancelled' && bal(o) > 0 : o.status === filter); }).reverse();
    return '<div class="chips">' + chips + '</div>' + addBtn('order', 'newOrder') + list(a, orderCard);
  },
  calendar: function () {
    var m = calMonth || today().slice(0, 7), y = Number(m.slice(0, 4)), mo = Number(m.slice(5)), day = calDay || today();
    var first = new Date(Date.UTC(y, mo - 1, 1)).getUTCDay(), days = new Date(Date.UTC(y, mo, 0)).getUTCDate(), orders = live();
    var cells = ['Ahd', 'Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab'].map(function (d) { return '<small>' + d + '</small>'; }).join('') + new Array(first + 1).join('<span></span>');
    for (var i = 1; i <= days; i++) {
      var key = m + '-' + (i < 10 ? '0' : '') + i, n = orders.filter(function (o) { return o.date === key; }).length;
      cells += '<button class="day' + (key === day ? ' on' : '') + (n ? ' has' : '') + '" data-day="' + key + '">' + i + (n ? '<b>' + n + '</b>' : '') + '</button>';
    }
    return '<div class="card"><div class="row"><button data-month="-1" aria-label="Bulan sebelum">‹</button><h2>' + new Date(m + '-15T12:00:00+08:00').toLocaleDateString(lang === 'bm' ? 'ms-MY' : 'en-MY', { month: 'long', year: 'numeric' }) + '</h2><button data-month="1" aria-label="Bulan depan">›</button></div><div class="cal">' + cells + '</div></div>' +
      '<h2>' + nice(day) + '</h2>' + list(orders.filter(function (o) { return o.date === day; }), orderCard);
  },
  follow: function () {
    return '<div class="banner"><img src="icon-192.png" alt=""></div>' + list(live().filter(function (o) { return o.followedUp !== today() && (o.status !== 'done' || bal(o) > 0); }), function (o) {
      var ag = agentOf(o), msg = 'Hai ' + (ag ? ag.name : o.customer) + ', ' + (lang === 'bm' ? 'peringatan untuk order ' : 'a reminder about order ') + o.no + ' (' + nice(o.date) + ')' + (!wait(o) && bal(o) > 0 ? '. ' + t('balance') + ': ' + rm(bal(o)) : '') + '. ' + t('thanks');
      return '<div class="card row follow"><div><b>' + esc(o.customer) + '</b> <small>' + o.no + '</small><br><small>' + nice(o.date) + ' • ' + (o.method === 'delivery' ? '🛵 ' : '🛍️ ') + t(o.method) + '</small></div><div><a class="btn sq wa" target="_blank" rel="noopener" href="' + esc(wa(ag ? ag.phone : o.phone, msg)) + '" aria-label="WhatsApp">💬</a> <button class="sq" data-done="' + o.id + '">✓</button></div></div>';
    });
  },
  payments: function () { return list(live().filter(function (o) { return !wait(o) && bal(o) > 0; }), orderCard); },
  catalogue: function () {
    return addBtn('product', 'addProduct') + catChips() + list(db.products, function (p) {
      return '<div class="card row" data-c="' + esc(p.category || '') + '" data-product="' + p.id + '">' + (p.image ? '<img class="photo" alt="" src="' + esc(p.image) + '">' : '') + '<div style="flex:1"><b>' + esc(p.name) + '</b><br><small>' + (p.active === 'no' ? '—' : t('active')) + (p.category ? ' • ' + esc(p.category) : '') + '</small></div><b>' + rm(p.price) + '</b></div>';
    });
  },
  stock: function () {
    return list(db.products, function (p) { return '<div class="card row" data-product="' + p.id + '"><b>' + esc(p.name) + '</b><span class="tag ' + (p.stock !== '' && p.stock <= 5 ? 'unpaid' : '') + '">' + (p.stock === '' ? t('made') : p.stock) + '</span></div>'; });
  },
  expenses: function () {
    return addBtn('expense', 'addExpense') + list(db.expenses.slice().reverse(), function (x) { return '<div class="card row"><div>' + esc(x.note) + '<br><small>' + nice(x.date) + '</small></div><b class="out">' + rm(x.amount) + '</b></div>'; });
  },
  agents: function () {
    return addBtn('agent', 'addAgent') + '<p><a class="btn" href="agent.html" target="_blank">Link agent ↗</a></p>' + list(db.agents || [], function (a) {
      return '<div class="card row"><div data-agent="' + a.id + '"><b>' + esc(a.name) + '</b><br><small>' + esc(a.phone) + (a.active === 'no' ? ' • —' : '') + ' ✎</small></div>' +
        '</div>';
    });
  },
  quotes: function () {
    return addBtn('quote', 'addQuote') + list(db.quotations.slice().reverse(), function (q) {
      var msg = q.no + '\n' + q.items.map(function (i) { return i.qty + 'x ' + i.name + ' ' + rm(i.price * i.qty); }).join('\n') + '\n' + t('total') + ': ' + rm(q.total);
      return '<div class="card row"><div><b>' + esc(q.customer) + '</b><br><small>' + q.no + ' • ' + rm(q.total) + '</small></div><a class="btn paid" target="_blank" rel="noopener" href="' + esc(wa(q.phone, msg)) + '">WhatsApp</a></div>';
    });
  }
};
function render() {
  document.body.classList.remove('guest');
  document.documentElement.lang = lang === 'bm' ? 'ms' : 'en';
  $('#top').innerHTML = '<button data-do="menu" aria-label="Menu">☰</button><h1>' + t(page) + '</h1><button data-do="refresh" aria-label="Refresh">↻</button><button class="seg" data-do="lang" aria-label="BM / EN"><span class="' + (lang === 'bm' ? 'on' : '') + '">BM</span><span class="' + (lang === 'en' ? 'on' : '') + '">EN</span></button>' + (demo ? '<span class="tag">+ DEMO</span>' : '');
  var count = { orders: live().filter(function (o) { return o.status !== 'done'; }).length, follow: live().filter(function (o) { return o.followedUp !== today() && (o.status !== 'done' || bal(o) > 0); }).length };
  $('#drawer').innerHTML = '<div class="hero"><img class="logo" src="icon-192.png" alt=""><div class="brand">' + esc(SHOP.name) + '</div><small>' + esc(SHOP.tagline) + ' ✨</small><br><span class="tag">' + (demo ? 'Demo' : t('sync') + ' 🟢') + '</span></div>' +
    Object.keys(PAGES).map(function (k) { return '<button class="menu ' + (k === page ? 'on' : '') + '" data-page="' + k + '"><i>' + ICON[k] + '</i>' + t(k) + (count[k] ? '<b class="badge">' + count[k] + '</b>' : '') + '</button>'; }).join('') +
    '<button class="menu pri" data-do="order"><i>➕</i>' + t('newOrder') + '</button><a class="btn" href="order.html" target="_blank">Link customer ↗</a> <a class="btn" href="agent.html" target="_blank">Link agent ↗</a> ' + (demo ? '' : '<button data-do="logout">' + t('logout') + '</button>');
  $('#view').innerHTML = PAGES[page]();
}
function open(html) { var d = $('#dlg'); d.innerHTML = html; if (!d.open) d.showModal(); }
function field(k, name, type, val, extra) { return '<label>' + t(k) + '<input name="' + name + '" type="' + type + '" value="' + esc(val) + '" ' + (extra || '') + '></label>'; }
function buttons() { return '<div class="row noprint"><button type="button" data-do="close">' + t('close') + '</button><button class="pri">' + t('save') + '</button></div>'; }
function itemInputs() {
  return db.products.filter(function (p) { return p.active !== 'no'; }).map(function (p) {
    return '<div class="row"><span>' + esc(p.name) + ' <small>' + rm(p.price) + '</small></span><input style="width:80px" type="number" min="0" step="1" inputmode="numeric" data-item="' + p.id + '" placeholder="0"></div>';
  }).join('');
}
function agentOf(o) { return (db.agents || []).filter(function (a) { return a.id === o.agentId; })[0]; }
var FORMS = {
  edit: function (o) {
    var have = {}; o.items.forEach(function (i) { have[i.productId] = i.qty; });
    return '<form data-action="editOrder"><input type="hidden" name="id" value="' + o.id + '"><h2>Edit item ' + esc(o.no) + '</h2><p><small>Letak 0 untuk buang item. Isi kuantiti pada item lain untuk ganti.</small></p>' +
      db.products.filter(function (p) { return p.active !== 'no' || have[p.id]; }).map(function (p) {
        return '<div class="row"><span>' + esc(p.name) + '</span><input style="width:80px" type="number" min="0" step="1" inputmode="numeric" aria-label="' + esc(p.name) + '" data-item="' + p.id + '" value="' + (have[p.id] || 0) + '"></div>';
      }).join('') + buttons() + '</form>';
  },
  agent: function (a) {
    a = a || { name:'', phone:'', rate:'', active:'yes' };
    return '<form data-action="saveAgent"><input type="hidden" name="id" value="' + esc(a.id || '') + '">' + field('name','name','text',a.name,'required') + field('phone','phone','tel',a.phone,'required') +
      field('newPin','pin','password','','inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="new-password"' + (a.id ? '' : ' required')) +
      '<select name="active"><option value="yes">Aktif</option><option value="no"' + (a.active === 'no' ? ' selected' : '') + '>Tidak aktif</option></select>' + buttons() + '</form>';
  },
  quote: function () { return '<form data-action="addQuote"><h2>' + t('addQuote') + '</h2>' + field('name','customer','text','','required') + field('phone','phone','tel','') + itemInputs() + buttons() + '</form>'; },
  expense: function () { return '<form data-action="addExpense"><h2>' + t('addExpense') + '</h2>' + field('detail','note','text','','required') + field('amount','amount','number','','min="0.01" step="0.01" required') + buttons() + '</form>'; },
  product: function (p) {
    p = p || { name:'', price:'', agentPrice:'', stock:'', active:'yes' };
    return '<form data-action="saveProduct"><input type="hidden" name="id" value="' + esc(p.id || '') + '"><input type="hidden" name="image" value="' + esc(p.image || '') + '"><img id="preview" class="photo big-photo" alt="" src="' + esc(p.image || '') + '"' + (p.image ? '' : ' hidden') + '><label>' + t('photo') + '<input type="file" accept="image/*" id="photo"></label>' + field('name','name','text',p.name,'required') + '<label>' + t('category') + '<select name="category"><option value="">-</option>' + CATS.map(function (c) { return '<option' + (p.category === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></label>' + field('price','price','number',p.price,'min="0" step="0.01" required') +
      field('agentPrice','agentPrice','number',p.agentPrice,'min="0" step="0.01"') + field('cost','cost','number',p.cost,'min="0" step="0.01"') + field('stockQty','stock','number',p.stock,'min="0" step="1"') +
      '<select name="active"><option value="yes">' + t('active') + '</option><option value="no"' + (p.active === 'no' ? ' selected' : '') + '>—</option></select>' + buttons() + '</form>';
  }
};
function showOrder(id) {
  var o = db.orders.filter(function (x) { return x.id === id; })[0], b = bal(o), p = paid(o);
  var rows = o.items.map(function (i) { return '<tr><td>' + i.qty + '× ' + esc(i.name) + '</td><td>' + rm(i.qty * i.price) + '</td></tr>'; }).join('');
  var tr = function (k, v) { return '<tr><td><b>' + k + '</b></td><td><b>' + v + '</b></td></tr>'; };
  open('<img class="logo" src="icon-192.png" alt=""><h2 style="text-align:center">' + esc(SHOP.name) + '</h2><p><span class="tag">' + t(b > 0 || o.status === 'cancelled' ? 'invoice' : 'receipt') + '</span> ' + o.no + '</p>' +
    (agentOf(o) ? '<p><span class="tag">Agent: ' + esc(agentOf(o).name) + '</span></p>' : '') + '<p><b>' + esc(o.customer) + '</b><br>' + esc(o.phone) + '<br>' + esc(o.address) + '<br>' + nice(o.date) + ' ' + esc(o.time) + ' • ' + t(o.method) + (o.notes ? '<br>' + esc(o.notes) : '') + '</p>' +
    '<table>' + rows + (o.deliveryFee ? '<tr><td>' + t('fee') + '</td><td>' + rm(o.deliveryFee) + '</td></tr>' : '') + tr(t('total'), rm(o.total)) + tr(t('paid'), rm(p)) + tr(t(o.status === 'cancelled' ? 'cancelled' : 'balance'), rm(b)) + '</table>' +
    (b <= 0 && o.status !== 'cancelled' ? '<div class="stamp">PAID</div>' : '') + '<p style="text-align:center">✨ ' + t('thanks') + ' 🐻</p><div class="noprint">' + (o.status === 'cancelled' ? '' : '<p><span class="tag">' + t('profit') + ': ' + rm(profit(o)) + '</span></p>') + '' +
    (db.proofs || []).filter(function (x) { return x.orderId === o.id; }).map(function (x, n) { return '<p><a class="btn paid" target="_blank" rel="noopener" href="' + esc(x.url) + '">Bukti bayaran ' + (n + 1) + '</a></p>'; }).join('') +
    (o.status !== 'cancelled' && o.method === 'delivery' ? '<form data-action="setFee"><input type="hidden" name="id" value="' + o.id + '">' + field('fee','deliveryFee','number',o.deliveryFee,'min="0" step="0.01"') + '<button>' + t('save') + '</button></form>' : '') + '<label>' + t('status') + '<select data-status="' + o.id + '">' +
    ['new','progress','done','cancelled'].map(function (s) { return '<option value="' + s + '"' + (s === o.status ? ' selected' : '') + '>' + t(s) + '</option>'; }).join('') + '</select></label>' +
    (o.status !== 'cancelled' && o.status !== 'done' ? '<p><button class="wide" data-edit="' + o.id + '">✏️ Edit item</button></p><p><a class="btn wa-btn" target="_blank" rel="noopener" href="' + esc(wa((agentOf(o) || o).phone, changeText(o))) + '">💬 Beritahu perubahan item</a></p>' : '') +
    (b < 0 ? '<p><span class="tag unpaid">Lebih bayar ' + rm(-b) + ', pulangkan duit</span></p>' : '') +
    (wait(o) ? '<p><button class="pri wide" data-confirm="' + o.id + '">✓ Sahkan order</button></p><small>Nak tolak? Tukar status kepada Batal.</small>' : '') +
    (!wait(o) && o.status !== 'cancelled' && b > 0 ? '<p><a class="btn wa-btn" target="_blank" rel="noopener" href="' + esc(wa((agentOf(o) || o).phone, payText(o))) + '">💬 Beritahu: dah sah, boleh bayar</a></p>' : '') +
    (b > 0 && !wait(o) && o.status !== 'cancelled' ? '<form data-action="addPayment"><input type="hidden" name="orderId" value="' + o.id + '">' + field('addPay','amount','number',b.toFixed(2),'min="0.01" step="0.01"') + '<button class="pri">' + t('addPay') + '</button></form>' : '') +
    '<p class="row"><button data-do="close">' + t('close') + '</button><a class="btn wa-btn" target="_blank" rel="noopener" href="' + esc(wa(o.phone, receiptText(o))) + '">WhatsApp</a><button data-do="print">' + t('print') + '</button></p></div>');
}
function showLogin() {
  document.body.classList.add('guest');
  $('#top').innerHTML = '<h1>' + esc(SHOP.name) + '</h1>';
  $('#drawer').innerHTML = ''; $('#dlg').close();
  $('#view').innerHTML = '<form id="login" class="card"><img class="logo" src="icon-192.png" alt=""><h2>Selamat datang ♡</h2>' + field('PIN','pin','password','','inputmode="numeric" autocomplete="current-password" placeholder="PIN" required') +
    '<div class="pad">' + ['1','2','3','4','5','6','7','8','9','x','0'].map(function (k) { return '<button type="button" data-key="' + k + '">' + (k === 'x' ? '⌫' : k) + '</button>'; }).join('') + '<button class="pri">' + t('login') + '</button></div></form>';
}
document.addEventListener('click', function (e) {
  var el = e.target.closest('[data-do],[data-edit],[data-confirm],[data-page],[data-plus],[data-minus],[data-day],[data-month],[data-key],[data-filter],[data-order],[data-product],[data-done],[data-agent],[data-payout]');
  if (!e.target.closest('#drawer') && !(el && el.dataset.do === 'menu')) $('#drawer').classList.remove('open');
  if (!el) return;
  var d = el.dataset;
  if (d.edit) open(FORMS.edit(db.orders.filter(function (o) { return o.id === d.edit; })[0]));
  else if (d.confirm) act('confirm', { id: d.confirm }).then(function (ok) { if (ok) showOrder(d.confirm); });
  else if (d.plus || d.minus) {
    var id = d.plus || d.minus; cart[id] = Math.max(0, (cart[id] || 0) + (d.plus ? 1 : -1));
    $('[data-qty="' + id + '"]').textContent = cart[id]; $('#cart').innerHTML = cartHtml();
  }
  else if (d.day) { calDay = d.day; render(); }
  else if (d.month) { var x = new Date((calMonth || today().slice(0, 7)) + '-15T12:00:00+08:00'); x.setMonth(x.getMonth() + Number(d.month)); calMonth = ymd(x).slice(0, 7); calDay = calMonth === today().slice(0, 7) ? '' : calMonth + '-01'; render(); }
  else if (d.key) { var pin = $('#login [name=pin]'); pin.value = d.key === 'x' ? pin.value.slice(0, -1) : (pin.value + d.key).slice(0, 8); }
  else if (d.page) { page = d.page; $('#drawer').classList.remove('open'); render(); }
  else if (d.filter) { filter = d.filter; render(); }
  else if (d.order) showOrder(d.order);
  else if (d.product) open(FORMS.product(db.products.filter(function (p) { return p.id === d.product; })[0]));
  else if (d.agent) open(FORMS.agent(db.agents.filter(function (a) { return a.id === d.agent; })[0]));
  else if (d.payout) { if (confirm(t('payCom') + '?')) act('payCommission', { agentId: d.payout }); }
  else if (d.done) act('followUp', { id: d.done });
  else if (d.do === 'menu') $('#drawer').classList.toggle('open');
  else if (d.do === 'lang') { lang = localStorage.lang = lang === 'bm' ? 'en' : 'bm'; render(); }
  else if (d.do === 'refresh') { api('list').then(render).catch(function (x) { toast(x.message); }); }
  else if (d.do === 'close') $('#dlg').close();
  else if (d.do === 'print') window.print();
  else if (d.do === 'logout') { delete localStorage.token; delete localStorage.cache; db = null; showLogin(); }
  else if (d.do === 'order') { page = 'counter'; $('#drawer').classList.remove('open'); render(); }
  else if (FORMS[d.do]) $('#drawer').classList.remove('open'), open(FORMS[d.do]());
});
document.addEventListener('change', function (e) { if (e.target.dataset.status) act('setStatus', { id: e.target.dataset.status, status: e.target.value }); });
document.addEventListener('submit', async function (e) {
  e.preventDefault();
  var f = e.target, data = Object.fromEntries(new FormData(f));
  if (f.id === 'login') {
    try {
      var r = await (await fetch(API_URL, { method: 'POST', body: JSON.stringify({ action: 'login', pin: data.pin }) })).json();
      if (!r.ok) throw new Error(r.error);
      localStorage.token = r.token; await api('list'); render();
    } catch (err) { toast(err.message); }
    return;
  }
  if (f.id === 'sale') { if (!cartItems().length) return toast('Pilih sekurang-kurangnya satu item'); return saveSale(data); }
  data.items = [].slice.call(f.querySelectorAll('[data-item]')).filter(function (i) { return Number(i.value) > 0; }).map(function (i) { return { productId: i.dataset.item, qty: Number(i.value) }; });
  act(f.dataset.action, data).then(function (ok) { if (ok && f.dataset.action === 'editOrder') showOrder(data.id); });
});
(async function () {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
  if (!demo && !localStorage.token) return showLogin();
  if (!demo && localStorage.cache) { db = JSON.parse(localStorage.cache); render(); }
  try { await api('list'); render(); } catch (e) { toast(e.message); }
})();

// Kecilkan gambar supaya muat dalam satu sel Google Sheet
document.addEventListener('change', async function (e) {
  if (e.target.id !== 'photo' || !e.target.files[0]) return;
  try {
    var img = await createImageBitmap(e.target.files[0]), side = 400, url;
    do {
      var c = document.createElement('canvas'), k = Math.min(img.width, img.height);
      c.width = c.height = side;
      c.getContext('2d').drawImage(img, (img.width - k) / 2, (img.height - k) / 2, k, k, 0, 0, side, side);
      url = c.toDataURL('image/jpeg', 0.7); side -= 50;
    } while (url.length > 45000 && side >= 100);
    $('#dlg [name=image]').value = url;
    $('#preview').src = url; $('#preview').hidden = false;
  } catch (x) { toast('Gambar tak boleh dibaca'); }
});
