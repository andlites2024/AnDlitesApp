// API AnD'lites. Jalankan setup() sekali, kemudian set SELLER_PIN dalam Project Settings > Script properties.
function setup() {
  var ss = SpreadsheetApp.getActive();
  Object.keys(TABLES).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.getRange(1, 1, 1, TABLES[name].length).setValues([TABLES[name]]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('FOLDER')) props.setProperty('FOLDER', DriveApp.createFolder('AnDlites Bukti Bayaran').getId());
  if (!props.getProperty('SECRET')) props.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var req = JSON.parse(e.postData.contents);
    lock.waitLock(20000);
    if (req.action === 'login') return out({ ok: true, token: login(String(req.pin)) });
    if (['catalogue', 'placeOrder', 'track', 'proof'].indexOf(req.action) >= 0) return out(publicRequest(req.action, req.data || {}));
    if (req.action === 'agentLogin') return out(agentLogin(req.data || {}));
    if (String(req.action).indexOf('agent') === 0) return out(agentRequest(req));
    checkToken(req.token);
    var db = load();
    if (req.action !== 'list') {
      var d = req.data || {};
      if (req.action === 'saveAgent') {
        if (d.pin && !/^\d{4}$/.test(d.pin)) throw new Error('PIN mesti 4 digit');
        d.pinHash = d.pin ? hash('pin:' + d.pin) : '';
      }
      applyAction(db, req.action, d, todayMY()).forEach(function (n) { save(n, db[n]); });
    }
    db.agents.forEach(function (a) { delete a.pinHash; });
    return out({ ok: true, db: db });
  } catch (err) {
    return out({ ok: false, error: err.message });
  } finally {
    lock.releaseLock();
  }
}
function todayMY() { return Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd'); }
function limit(key, max, secs) {
  var cache = CacheService.getScriptCache(), n = Number(cache.get(key) || 0);
  if (n >= max) throw new Error('Terlalu banyak cubaan. Cuba lagi nanti.');
  cache.put(key, String(n + 1), secs);
}
function publicRequest(action, d) {
  var db = load();
  if (action === 'catalogue') return { ok: true, products: catalogue(db) };
  if (action === 'placeOrder') {
    limit('newOrders', 30, 3600);
    var o = placeOrder(db, d, todayMY());
    save('orders', db.orders); save('products', db.products);
    notify(orderText('🛎️ Order baru (customer)', o));
    return { ok: true, order: myOrder(db, o) };
  }
  limit('look:' + String(d.no).trim().toUpperCase(), 15, 900);
  var mine = findMine(db, d);
  if (action === 'proof') {
    saveProof(db, mine, d.image);
  }
  return { ok: true, order: myOrder(db, mine) };
}
function hash(s) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(s, PropertiesService.getScriptProperties().getProperty('SECRET'))); }
// Tukar PIN agent akan batalkan sesi lama agent tu
function agentToken(a, exp) { return exp + '~' + a.id + '~' + hash('agent:' + exp + ':' + a.id + ':' + a.pinHash); }
function agentLogin(d) {
  var key = phoneKey(d.phone);
  limit('agentpin:' + key, 5, 3600);
  var a = load().agents.filter(function (x) { return phoneKey(x.phone) === key && x.active !== 'no'; })[0];
  if (!a || a.pinHash !== hash('pin:' + d.pin)) throw new Error('Telefon atau PIN salah');
  CacheService.getScriptCache().remove('agentpin:' + key);
  return { ok: true, token: agentToken(a, Date.now() + 30 * 86400000) };
}
function agentRequest(req) {
  var db = load(), x = String(req.token || '').split('~'), d = req.data || {};
  var a = db.agents.filter(function (y) { return y.id === x[1] && y.active !== 'no'; })[0];
  if (!a || !(Number(x[0]) > Date.now()) || agentToken(a, x[0]) !== req.token) throw new Error('AUTH');
  if (req.action === 'agentOrder') {
    limit('agentorder:' + a.id, 30, 3600);
    var made = agentOrder(db, a, d, todayMY());
    save('orders', db.orders); save('products', db.products);
    notify(orderText('🛎️ Order baru (agent ' + a.name + ')', made));
  }
  if (req.action === 'agentProof') {
    var o = find(db.orders, d.id);
    if (o.agentId !== a.id) throw new Error('Rekod tak jumpa');
    saveProof(db, o, d.image);
  }
  return { ok: true, view: agentView(db, a) };
}
function saveProof(db, order, image) {
  var img = String(image || ''), head = 'data:image/jpeg;base64,';
  if (img.indexOf(head) !== 0 || img.length > 3000000) throw new Error('Gambar tak sah atau terlalu besar');
  if (order.confirmed === 'no') throw new Error('Order belum disahkan. Tunggu pengesahan dulu.');
  if (order.status === 'cancelled' || myOrder(db, order).proofs >= 3) throw new Error('Tak boleh upload lagi. Sila WhatsApp kami.');
  limit('uploads', 30, 3600);
  var blob = Utilities.newBlob(Utilities.base64Decode(img.slice(head.length)), 'image/jpeg', order.no + '.jpg');
  var file = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FOLDER')).createFile(blob);
  db.proofs.push({ id: newId(), orderId: order.id, url: file.getUrl(), date: todayMY() });
  save('proofs', db.proofs);
  notify('💰 Bukti bayaran diterima: ' + order.no + ' (' + order.customer + ')\nSemak akaun dulu, lepas tu rekod bayaran.\n' + file.getUrl());
}
// ---- Notifikasi Telegram ----
function orderText(title, o) {
  return title + '\n' + o.no + ' • ' + o.customer + ' • ' + o.phone + '\n' + o.date + ' ' + o.time + ' • ' + (o.method === 'delivery' ? 'Hantar: ' + o.address : 'Ambil sendiri') + '\n' +
    o.items.map(function (i) { return i.qty + 'x ' + i.name; }).join('\n') + '\nJumlah: RM' + Number(o.total).toFixed(2) + (o.notes ? '\nNota: ' + o.notes : '') + '\n⏳ Buka app untuk sahkan order';
}
function telegram(method, payload) {
  var token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_TOKEN');
  if (!token) throw new Error('TELEGRAM_TOKEN belum diset');
  return JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + method, { method: 'post', payload: payload || {} }).getContentText());
}
// Kalau Telegram gagal, order tetap masuk
function notify(message) {
  try {
    var chat = PropertiesService.getScriptProperties().getProperty('TELEGRAM_CHAT');
    if (chat) telegram('sendMessage', { chat_id: chat, text: message });
  } catch (err) { console.log('Telegram gagal'); }
}
// Run sekali selepas hantar mesej kepada bot
function setupTelegram() {
  var updates = telegram('getUpdates').result.filter(function (u) { return u.message; });
  if (!updates.length) throw new Error('Hantar mesej "hai" kepada bot dulu, lepas tu Run semula');
  var chat = String(updates[updates.length - 1].message.chat.id);
  PropertiesService.getScriptProperties().setProperty('TELEGRAM_CHAT', chat);
  telegram('sendMessage', { chat_id: chat, text: "✅ Notifikasi AnD'lites dah aktif" });
}
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function login(pin) {
  var cache = CacheService.getScriptCache(), fails = Number(cache.get('fails') || 0);
  if (fails >= 5) throw new Error('Terlalu banyak cubaan. Cuba lagi 1 jam.');
  var real = PropertiesService.getScriptProperties().getProperty('SELLER_PIN');
  if (!real || pin !== real) { cache.put('fails', String(fails + 1), 3600); throw new Error('PIN salah'); }
  cache.remove('fails');
  var exp = Date.now() + 30 * 86400000;
  return exp + '.' + sign(exp);
}
// Tukar PIN akan batalkan semua sesi lama
function sign(exp) {
  var p = PropertiesService.getScriptProperties();
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(exp + ':' + p.getProperty('SELLER_PIN'), p.getProperty('SECRET')));
}
function checkToken(t) {
  var x = String(t || '').split('.');
  if (Number(x[0]) < Date.now() || x[1] !== sign(x[0]) || !x[1]) throw new Error('AUTH');
}

var NUMS = ['cost', 'rate', 'commission', 'price', 'agentPrice', 'stock', 'deliveryFee', 'total', 'amount'];
function load() {
  var db = {};
  Object.keys(TABLES).forEach(function (name) {
    var rows = SpreadsheetApp.getActive().getSheetByName(name).getDataRange().getDisplayValues();
    var head = rows.shift();
    db[name] = rows.filter(function (r) { return r[0]; }).map(function (r) {
      var o = {};
      head.forEach(function (k, i) {
        var v = r[i];
        if (k === 'items') v = JSON.parse(v || '[]');
        else if (NUMS.indexOf(k) >= 0 && v !== '') v = Number(v);
        o[k] = v;
      });
      return o;
    });
  });
  return db;
}
function save(name, list) {
  var sh = SpreadsheetApp.getActive().getSheetByName(name), cols = TABLES[name];
  var rows = list.map(function (o) {
    return cols.map(function (k) {
      var v = k === 'items' ? JSON.stringify(o[k]) : String(o[k] == null ? '' : o[k]);
      return /^[=+\-@']/.test(v) ? "'" + v : v; // elak formula injection
    });
  });
  var old = sh.getLastRow();
  sh.getRange(1, 1, 1, cols.length).setValues([cols]);
  if (rows.length) sh.getRange(2, 1, rows.length, cols.length).setNumberFormat('@').setValues(rows);
  if (old > rows.length + 1) sh.getRange(rows.length + 2, 1, old - rows.length - 1, cols.length).clearContent();
}
