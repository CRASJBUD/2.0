/* =====================================================================================
   tema.js — os temas (igual ao de hoje) e a barrinha de escolha do menu da conta.
   As classes ficam em css/temas.css (html.dark, html.t-sepia, html.t-rose, html.t-descanso);
   o "claro" é o padrão (sem classe). Aqui o tema é guardado por uma CHAVE
   (claro/escuro/sepia/rose/descanso) e mapeado para a classe na hora de aplicar.
   A chave fica no localStorage 'cras_tema' (o index.html aplica antes de desenhar a tela)
   e também nas preferências do usuário (BD.rpc('minhas_preferencias')).
   ===================================================================================== */
const Tema = (() => {
  // [chave, rótulo] — a chave é o que vai para o banco e para o localStorage.
  const TEMAS = [['claro', 'Claro'], ['escuro', 'Escuro'], ['sepia', 'Sépia'], ['rose', 'Rosé'], ['descanso', 'Descanso']];
  // Cor do contorno de cada botão da barrinha.
  const COR = { claro: '#4f8fe6', escuro: '#1d1d1f', sepia: '#8b6b43', rose: '#a7697a', descanso: '#5b8668' };
  // Chave → classe do <html>.
  const CLASSE = { claro: '', escuro: 'dark', sepia: 't-sepia', rose: 't-rose', descanso: 't-descanso' };
  // De classe → chave (aceita valores antigos, por segurança).
  const DE_CLASSE = { dark: 'escuro', 't-sepia': 'sepia', 't-rose': 'rose', 't-descanso': 'descanso' };

  function normaliza(k) { return CLASSE[k] !== undefined ? k : (DE_CLASSE[k] || 'claro'); }
  function atual() { try { return normaliza(localStorage.getItem('cras_tema') || 'claro'); } catch (e) { return 'claro'; } }

  // Aplica a chave: troca a classe do <html> e guarda no localStorage. Devolve a chave normalizada.
  function aplica(k) {
    k = normaliza(k);
    // Tira só as classes de tema (outras classes do <html>, se existirem, ficam) e põe a nova.
    const h = document.documentElement.classList;
    Object.keys(DE_CLASSE).forEach(c => h.remove(c));
    if (CLASSE[k]) h.add(CLASSE[k]);
    try { localStorage.setItem('cras_tema', k); } catch (e) { }
    return k;
  }

  // Aplica e grava nas preferências. Se o banco falhar, fica só neste navegador (não é grave).
  async function escolhe(k) {
    k = aplica(k);
    try { await BD.rpc('minhas_preferencias', { p: { tema: k } }); } catch (e) { }
    return k;
  }

  // A barrinha de botões: sem fundo; o contorno de cada um é a cor do tema; o escolhido fica grosso.
  function btnHtml() {
    const cur = atual();
    return '<div class="sub" style="width:100%;margin-bottom:2px">Tema</div><div class="temaBar">' +
      TEMAS.map(x => '<button type="button" class="' + (x[0] === cur ? 'on' : '') + '" style="--tc:' + COR[x[0]] + '" data-tema="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>';
  }

  return { TEMAS, atual, aplica, escolhe, btnHtml };
})();
