// Logik bisnes. Fail ini SAMA dengan apps-script/Logic.gs (app guna untuk demo, server guna untuk data sebenar).
var TABLES = {
  products: ['id','name','price','agentPrice','stock','active'],
  orders: ['id','no','customer','phone','address','date','time','method','status','items','deliveryFee','total','notes','followedUp','createdAt'],
  payments: ['id','orderId','amount','date','note'],
  expenses: ['id','amount','date','note'],
  quotations: ['id','no','customer','phone','items','total','date','status'],
  proofs: ['id','orderId','url','date']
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
    return { productId: p.id, name: p.name, price: Number(p.price), qty: q };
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
      stock: d.stock === '' || d.stock == null ? '' : money(d.stock), active: d.active === 'no' ? 'no' : 'yes' };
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
    return ['orders', 'products'];
  }
  if (action === 'setFee') {
    var f = find(db.orders, d.id), newFee = money(d.deliveryFee || 0), tot = money(sum(f.items) + newFee);
    need(tot >= paidFor(db, f.id), 'Jumlah kurang daripada bayaran diterima');
    f.deliveryFee = newFee; f.total = tot;
    return ['orders'];
  }
  if (action === 'followUp') { find(db.orders, d.id).followedUp = today; return ['orders']; }
  if (action === 'addPayment') {
    var t = find(db.orders, d.orderId), amt = money(d.amount);
    need(t.status !== 'cancelled', 'Order dah dibatalkan');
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
    return { id: p.id, name: p.name, price: p.price, soldOut: p.stock !== '' && Number(p.stock) <= 0 };
  });
}
function findMine(db, d) {
  var no = String(d.no || '').trim().toUpperCase(), key = phoneKey(d.phone);
  return need(db.orders.filter(function (o) { return o.no === no && key && phoneKey(o.phone) === key; })[0], 'Order tak jumpa. Semak no. order & telefon.');
}
function myOrder(db, o) {
  return { no: o.no, customer: o.customer, date: o.date, time: o.time, method: o.method, status: o.status, items: o.items,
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
  return db.orders[db.orders.length - 1];
}
