/* =====================================================================================
   marca.js — a marca do CRAS (telhado + 7 pessoas, as cores do logo oficial), igual à de hoje.
   Uso no HTML: <span class="cmarca cm-intro" data-marca data-txt="1" style="--w:140px"></span>
     data-txt="1" → escreve "CRAS / JARDIM BRASÍLIA" embaixo.
   Animações (CSS em base.css): cm-intro = entrada; cm-load = "carregando" (onda).
   ===================================================================================== */
const Marca = (() => {
  // [cor, altura do topo]: cadeirante, criança, mãe, adulto, adulto, gestante, idoso
  const PESSOAS = [['#e3262d', 70], ['#22306e', 72], ['#20a14b', 58], ['#f2d40c', 52], ['#e01f87', 57], ['#f39017', 58], ['#a26a8f', 63]];

  function html(comTexto) {
    const ps = PESSOAS.map((p, i) => {
      const x = 24 + i * 12, t = p[1];
      return '<g class="p" style="--i:' + i + '"><circle cx="' + x + '" cy="' + (t - 6.5) + '" r="4.6" fill="' + p[0] + '"/>' +
        '<rect x="' + (x - 4.2) + '" y="' + t + '" width="8.4" height="' + (94 - t) + '" rx="4.2" fill="' + p[0] + '"/></g>';
    }).join('');
    return '<svg viewBox="0 0 120 98" aria-hidden="true"><path class="teto" pathLength="1" d="M8 44 L60 8 L112 44"/>' + ps + '</svg>' +
      (comTexto ? '<span class="nm">CRAS</span><span class="lc">JARDIM BRASÍLIA</span>' : '');
  }

  // Desenha todas as marcas da página.
  function desenhar(raiz) {
    (raiz || document).querySelectorAll('[data-marca]').forEach(e => { e.innerHTML = html(e.dataset.txt === '1'); });
  }

  // Troca a animação. modo: 'intro' (entrada), 'load' (carregando) ou '' (parada).
  // O "void offsetWidth" força o navegador a recomeçar a animação do zero.
  function modo(el, m) {
    if (!el) return;
    el.className = 'cmarca';
    void el.offsetWidth;
    if (m) el.classList.add('cm-' + m);
  }

  return { html, desenhar, modo };
})();
