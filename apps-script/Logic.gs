// Logik bisnes. Fail ini SAMA dengan apps-script/Logic.gs (app guna untuk demo, server guna untuk data sebenar).
var CATS = ['Frozen', 'Desserts', 'Ready to Eat', 'Cookies'];
var TABLES = {
  products: ['id','name','price','agentPrice','stock','active','commission','cost','image','category'],
  orders: ['id','no','customer','phone','address','date','time','method','status','items','deliveryFee','total','notes','followedUp','createdAt','agentId','commission','commissionPaid','confirmed'],
  payments: ['id','orderId','amount','date','note'],
  expenses: ['id','amount','date','note'],
  quotations: ['id','no','customer','phone','items','total','date','status'],
  proofs: ['id','orderId','url','date'],
  agents: ['id','name','phone','pinHash','rate','active']
};
function money(n) { n = Number(n); if (!isFinite(n) || n < 0) throw new Error('Jumlah tak sah'); return Math.round(n * 100) / 100; }
function text(s) { return String(s == null ? '' : s).slice(0, 500); }
function need(v, msg) { if (!v) throw new Error(msg); return v; }
function find(list, id) { return need(list.filter(function (x) { return x.id === id; })[0], 'Rekod tak jumpa'); }
function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function cleanItems(db, items) {
  need(items && items.length, 'Pilih sekurang-kurangnya satu item');
  return items.map(function (i) {
    var p = find(db.products, i.productId), q = Number(i.qty);
    need(q > 0 && q % 1 === 0, 'Kuantiti tak sah');
    return { productId: p.id, name: p.name, price: Number(p.price), cost: Number(p.cost || 0), qty: q };
  });
}
function sum(items) { return money(items.reduce(function (t, i) { return t + i.price * i.qty; }, 0)); }
function moveStock(db, items, sign) {
  items.forEach(function (i) {
    var p = db.products.filter(function (x) { return x.id === i.productId; })[0];
    if (!p || p.stock === '') return; // stok kosong = buat ikut order
    var left = Number(p.stock) + sign * i.qty;
    need(left >= 0, 'Stok ' + p.name + ' tak cukup');
    p.stock = left;
  });
}
function nextNo(list, prefix) {
  return prefix + (list.reduce(function (m, x) { return Math.max(m, Number(String(x.no).split('-')[1]) || 0); }, 100) + 1);
}
// Pulangkan senarai jadual yang berubah
function applyAction(db, action, d, today) {
  if (action === 'saveProduct') {
    var p = { id: d.id || newId(), name: need(text(d.name).trim(), 'Isi nama produk'), price: money(d.price),
      agentPrice: d.agentPrice === '' || d.agentPrice == null ? '' : money(d.agentPrice),
      stock: d.stock === '' || d.stock == null ? '' : money(d.stock), active: d.active === 'no' ? 'no' : 'yes', commission: money(d.commission || 0), cost: money(d.cost || 0), image: String(d.image || ''), category: CATS.indexOf(d.category) >= 0 ? d.category : '' };
    need(!p.image || (p.image.length <= 45000 && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(p.image)), 'Gambar tak sah atau terlalu besar');
    if (d.id) Object.assign(find(db.products, d.id), p); else db.products.push(p);
    return ['products'];
  }
  if (action === 'addOrder') {
    var items = cleanItems(db, d.items), fee = money(d.deliveryFee || 0);
    var o = { id: newId(), no: nextNo(db.orders, 'INV-'), customer: need(text(d.customer).trim(), 'Isi nama customer'),
      phone: text(d.phone), address: text(d.address), date: need(text(d.date), 'Pilih tarikh'), time: text(d.time),
      method: d.method === 'delivery' ? 'delivery' : 'pickup', status: 'new', items: items, deliveryFee: fee,
      total: money(sum(items) + fee), notes: text(d.notes), followedUp: '', createdAt: today };
    moveStock(db, items, -1);
    db.orders.push(o);
    return ['orders', 'products'];
  }
  if (action === 'setStatus') {
    var ord = find(db.orders, d.id);
    need(['new', 'progress', 'done', 'cancelled'].indexOf(d.status) >= 0, 'Status tak sah');
    if (ord.status !== 'cancelled' && d.status === 'cancelled') moveStock(db, ord.items, 1);
    if (ord.status === 'cancelled' && d.status !== 'cancelled') moveStock(db, ord.items, -1);
    ord.status = d.status;
    if (d.status === 'progress' || d.status === 'done') ord.confirmed = 'yes';
    return ['orders', 'products'];
  }
  if (action === 'saveAgent') {
    var old = d.id ? find(db.agents, d.id) : null, key = phoneKey(d.phone), rate = money(d.rate || 0);
    need(key.length >= 9, 'No. telefon tak sah');
    need(rate <= 100, 'Komisen maksimum 100%');
    need(!db.agents.some(function (x) { return x.id !== d.id && phoneKey(x.phone) === key; }), 'No. telefon dah digunakan');
    need(old || d.pinHash, 'Set PIN 6 digit');
    var ag = { id: d.id || newId(), name: need(text(d.name).trim(), 'Isi nama'), phone: key, pinHash: d.pinHash || old.pinHash, rate: rate, active: d.active === 'no' ? 'no' : 'yes' };
    if (old) Object.assign(old, ag); else db.agents.push(ag);
    return ['agents'];
  }
  if (action === 'payCommission') {
    var who = find(db.agents, d.agentId), ready = commissionReady(db, who.id);
    var amount = money(ready.reduce(function (s, o) { return s + Number(o.commission); }, 0));
    need(amount > 0, 'Tiada komisen untuk dibayar');
    ready.forEach(function (o) { o.commissionPaid = today; });
    db.expenses.push({ id: newId(), amount: amount, date: today, note: 'Komisen ' + who.name });
    return ['orders', 'expenses'];
  }
  if (action === 'setFee') {
    var f = find(db.orders, d.id), newFee = money(d.deliveryFee || 0), tot = money(sum(f.items) + newFee);
    need(tot >= paidFor(db, f.id), 'Jumlah kurang daripada bayaran diterima');
    f.deliveryFee = newFee; f.total = tot;
    return ['orders'];
  }
  if (action === 'confirm') {
    var c = find(db.orders, d.id);
    need(c.status !== 'cancelled', 'Order dah dibatalkan');
    c.confirmed = 'yes';
    return ['orders'];
  }
  if (action === 'editOrder') {
    var e = find(db.orders, d.id);
    need(e.status !== 'cancelled' && e.status !== 'done', 'Order ni dah tak boleh diedit');
    moveStock(db, e.items, 1);
    var next = cleanItems(db, d.items);
    next.forEach(function (i) {
      // item asal kekal harga asal; item ganti ikut harga semasa (harga agent untuk order agent)
      var was = e.items.filter(function (x) { return x.productId === i.productId; })[0];
      if (was) { i.price = was.price; i.cost = was.cost; }
      else if (e.agentId) i.price = agentPriceOf(find(db.products, i.productId));
    });
    moveStock(db, next, -1);
    e.items = next;
    e.total = money(sum(next) + Number(e.deliveryFee || 0));
    return ['orders', 'products'];
  }
  if (action === 'followUp') { find(db.orders, d.id).followedUp = today; return ['orders']; }
  if (action === 'addPayment') {
    var t = find(db.orders, d.orderId), amt = money(d.amount);
    need(t.status !== 'cancelled', 'Order dah dibatalkan');
    need(t.confirmed !== 'no', 'Sahkan order dulu');
    var paid = db.payments.filter(function (x) { return x.orderId === t.id; }).reduce(function (s, x) { return s + Number(x.amount); }, 0);
    need(amt > 0 && amt <= money(Number(t.total) - paid), 'Jumlah melebihi baki');
    db.payments.push({ id: newId(), orderId: t.id, amount: amt, date: today, note: text(d.note) });
    return ['payments'];
  }
  if (action === 'addExpense') {
    var a = money(d.amount); need(a > 0, 'Isi jumlah');
    db.expenses.push({ id: newId(), amount: a, date: today, note: need(text(d.note).trim(), 'Isi butiran') });
    return ['expenses'];
  }
  if (action === 'addQuote') {
    var qi = cleanItems(db, d.items);
    db.quotations.push({ id: newId(), no: nextNo(db.quotations, 'QT-'), customer: need(text(d.customer).trim(), 'Isi nama customer'),
      phone: text(d.phone), items: qi, total: sum(qi), date: today, status: 'open' });
    return ['quotations'];
  }
  throw new Error('Tindakan tak dikenali');
}

// ---- Customer (tanpa login) ----
function paidFor(db, id) { return money(db.payments.filter(function (p) { return p.orderId === id; }).reduce(function (s, p) { return s + Number(p.amount); }, 0)); }
function phoneKey(p) { return String(p || '').replace(/\D/g, '').replace(/^60/, '0'); }
function catalogue(db) {
  return db.products.filter(function (p) { return p.active !== 'no'; }).map(function (p) {
    return { id: p.id, name: p.name, price: p.price, image: p.image || '', category: p.category || '', soldOut: p.stock !== '' && Number(p.stock) <= 0 };
  });
}
function findMine(db, d) {
  var no = String(d.no || '').trim().toUpperCase(), key = phoneKey(d.phone);
  return need(db.orders.filter(function (o) { return o.no === no && !o.agentId && key && phoneKey(o.phone) === key; })[0], 'Order tak jumpa. Semak no. order & telefon.');
}
function myOrder(db, o) {
  return { confirmed: o.confirmed !== 'no', no: o.no, customer: o.customer, date: o.date, time: o.time, method: o.method, status: o.status,
    items: o.items.map(function (i) { return { name: i.name, price: i.price, qty: i.qty }; }),
    deliveryFee: o.deliveryFee, total: o.total, paid: paidFor(db, o.id),
    proofs: db.proofs.filter(function (p) { return p.orderId === o.id; }).length };
}
// Harga sentiasa dikira dari senarai produk, bukan dari phone customer
function placeOrder(db, d, today) {
  need(phoneKey(d.phone).length >= 9, 'No. telefon tak sah');
  need(/^\d{4}-\d{2}-\d{2}$/.test(d.date) && d.date >= today, 'Tarikh tak sah');
  need(d.method !== 'delivery' || text(d.address).trim(), 'Isi alamat');
  (d.items || []).forEach(function (i) {
    need(Number(i.qty) <= 50, 'Lebih 50 unit, sila WhatsApp kami');
    need(find(db.products, i.productId).active !== 'no', 'Produk tak dijual');
  });
  applyAction(db, 'addOrder', { customer: d.customer, phone: d.phone, address: d.address, date: d.date, time: d.time,
    method: d.method, items: d.items, deliveryFee: 0, notes: '[Online] ' + text(d.notes) }, today);
  var made = db.orders[db.orders.length - 1];
  made.confirmed = 'no';
  return made;
}

// ---- Agent ----
// Komisen layak dibayar bila order siap dan dah dibayar penuh
function commissionReady(db, agentId) {
  return db.orders.filter(function (o) { return o.agentId === agentId && o.status === 'done' && !o.commissionPaid && Number(o.commission) > 0 && paidFor(db, o.id) >= Number(o.total); });
}
function agentPriceOf(p) { return p.agentPrice === '' || p.agentPrice == null ? Number(p.price) : Number(p.agentPrice); }
function agentOrder(db, agent, d, today) {
  need(/^\d{4}-\d{2}-\d{2}$/.test(d.date) && d.date >= today, 'Tarikh tak sah');
  (d.items || []).forEach(function (i) { need(find(db.products, i.productId).active !== 'no', 'Produk tak dijual'); });
  applyAction(db, 'addOrder', { customer: d.customer, phone: d.phone, address: d.address, date: d.date, time: d.time, method: d.method, items: d.items, deliveryFee: 0, notes: d.notes }, today);
  var o = db.orders[db.orders.length - 1];
  o.items.forEach(function (i) { i.price = agentPriceOf(find(db.products, i.productId)); });
  o.total = sum(o.items);
  o.agentId = agent.id;
  o.commission = 0; // agent untung daripada beza harga jual dan harga agent
  o.commissionPaid = '';
  o.confirmed = 'no';
  return o;
}
function agentView(db, agent) {
  var mine = db.orders.filter(function (o) { return o.agentId === agent.id; });
  var total = function (a) { return money(a.reduce(function (s, o) { return s + Number(o.commission || 0); }, 0)); };
  return { name: agent.name,
    products: catalogue(db).map(function (p) { var full = find(db.products, p.id); p.price = agentPriceOf(full); p.retail = Number(full.price); return p; }),
    orders: mine.map(function (o) { var v = myOrder(db, o); v.id = o.id; v.commission = o.commission; v.commissionPaid = o.commissionPaid; return v; }).reverse(),
    ready: total(commissionReady(db, agent.id)), received: total(mine.filter(function (o) { return o.commissionPaid; })) };
}
