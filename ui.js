// Butang kategori + butang install (PWA), dikongsi semua halaman
function catChips() {
  return '<div class="chips">' + [''].concat(CATS).map(function (c, i) { return '<button type="button" data-cat="' + c + '"' + (i ? '' : ' class="pri"') + '>' + (c || 'Semua') + '</button>'; }).join('') + '</div>';
}
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-cat]');
  if (!b) return;
  [].forEach.call(document.querySelectorAll('[data-cat]'), function (x) { x.classList.toggle('pri', x === b); });
  [].forEach.call(document.querySelectorAll('[data-c]'), function (x) { x.hidden = !!b.dataset.cat && x.dataset.c !== b.dataset.cat; });
});
(function () {
  if (/order\.html/.test(location.pathname)) return; // install untuk owner & agent
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;
  var prompt = null, btn = document.createElement('button');
  btn.id = 'install'; btn.className = 'pri'; btn.textContent = '📲 Install app'; btn.hidden = true;
  document.body.appendChild(btn);
  var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (ios) btn.hidden = false;
  addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); prompt = e; btn.hidden = false; });
  addEventListener('appinstalled', function () { btn.hidden = true; });
  btn.onclick = function () {
    if (prompt) { prompt.prompt(); prompt = null; btn.hidden = true; }
    else alert('Dalam Safari: tekan butang Share, lepas tu "Add to Home Screen".');
  };
})();
