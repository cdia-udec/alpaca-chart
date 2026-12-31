// alpaca-chart · portada: los hilos, las pestañas y los gráficos en vivo. Sin dependencias.
(function () {
  var live = JSON.parse(document.getElementById('pa-home').textContent);

  // Un gráfico se monta cuando se acerca a la pantalla (y no mientras su pestaña está oculta).
  function mount(fig) {
    var d = live[fig.getAttribute('data-live')];
    if (!d || fig.hasAttribute('data-on')) return;
    fig.setAttribute('data-on', '');
    site.mount(fig, d.spec, { fixed: d.fixed });
  }
  var figs = [].slice.call(document.querySelectorAll('[data-live]'));
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); mount(e.target); } });
    }, { rootMargin: '400px' });
    figs.forEach(function (f) { io.observe(f); });
  } else figs.forEach(mount);

  // ── Pestañas ─────────────────────────────────────────────────────────────
  document.querySelectorAll('[data-tabs]').forEach(function (box) {
    var btns = [].slice.call(box.querySelectorAll('[data-tab]'));
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        btns.forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
        box.querySelectorAll('[data-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-panel') !== b.getAttribute('data-tab'); });
      });
    });
  });

  // ── Hilos: al apuntar uno, ése se tiñe y el resto vuelve a la lana ───────
  var box = document.getElementById('threads'), cap = document.getElementById('cap'), rest = cap.innerHTML, on = null;
  function pick(a) {
    if (a === on) return;
    if (on) on.classList.remove('is-on');
    on = a;
    box.classList.toggle('on', !!a);
    if (!a) { cap.innerHTML = rest; return; }
    a.classList.add('is-on');
    var k = a.getAttribute('data-k'), l = a.getAttribute('data-l'), b = document.createElement('b');
    b.className = 'bad';
    b.textContent = a.getAttribute('data-n') + '.';
    cap.textContent = ' ' + site.t('Type ' + a.getAttribute('data-t') + ': ' + l + ' characters and ' + k + (k === '1' ? ' option' : ' options') + ', besides the data and the text.',
      'Tipo ' + a.getAttribute('data-t') + ': ' + l + ' caracteres y ' + k + (k === '1' ? ' opción' : ' opciones') + ', además de los datos y los textos.');
    cap.insertBefore(b, cap.firstChild);
  }
  box.addEventListener('pointermove', function (e) { if (e.pointerType !== 'touch') pick(e.target.closest('a')); });
  box.addEventListener('pointerleave', function () { pick(null); });
})();
