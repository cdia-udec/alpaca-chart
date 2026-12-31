// Galería: filtra los ejemplos por familia o por texto y abre el código de cada uno.
// Los gráficos en vivo están en la página de cada ejemplo; aquí sólo hay dibujos.
(function () {
  var t = site.t;
  var chips = [].slice.call(document.querySelectorAll('.chips button'));
  var cards = [].slice.call(document.querySelectorAll('.tcard'));
  var input = document.getElementById('q');
  var empty = document.querySelector('.empty');
  var current = 'all';
  function norm(s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function filter() {
    var q = norm(input.value.trim()), n = 0;
    cards.forEach(function (c) {
      var ok = (current === 'all' || c.getAttribute('data-fam') === current) && (!q || norm(c.getAttribute('data-search')).indexOf(q) >= 0);
      c.hidden = !ok;
      if (ok) n++;
    });
    empty.hidden = n > 0;
  }
  function pick(id) {
    current = id;
    chips.forEach(function (c) { c.setAttribute('aria-pressed', c.getAttribute('data-fam') === id ? 'true' : 'false'); });
    filter();
  }
  chips.forEach(function (ch) {
    ch.addEventListener('click', function () {
      pick(ch.getAttribute('data-fam'));
      try { history.replaceState(null, '', current === 'all' ? location.pathname : '#' + current); } catch (e) {}
    });
  });
  document.querySelectorAll('[data-code]').forEach(function (b) {
    b.addEventListener('click', function () {
      var box = document.getElementById(b.getAttribute('aria-controls'));
      box.hidden = !box.hidden;
      b.setAttribute('aria-expanded', String(!box.hidden));
      b.textContent = box.hidden ? t('See code', 'Ver código') : t('Hide code', 'Ocultar código');
    });
  });
  // examples/#maps abre con esa familia elegida.
  var h = location.hash.slice(1);
  if (h && chips.some(function (c) { return c.getAttribute('data-fam') === h; })) pick(h);
  input.addEventListener('input', filter);
  window.addEventListener('keydown', function (e) {
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); input.focus(); }
  });
})();
