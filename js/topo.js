/* =====================================================================================
   topo.js — a barra superior (logo + título), o menu da conta e a medição do topo.
   Igual à de hoje: logo .cmTopo animado, título "CRAS · Atendimento", botão da conta com
   nome e perfil, e um menu (.menu) com o seletor de tema em barrinha e o Sair.
   As alturas da barra e das abas são medidas aqui (--hh/--nh), para nada ficar por baixo.
   ===================================================================================== */
const Topo = (() => {
  const $ = id => document.getElementById(id);

  // Mede a barra superior e a barra de abas e guarda em variáveis CSS (usadas nos "sticky").
  function medeTopo() {
    const h = document.querySelector('header'), n = $('nav'), r = document.documentElement.style;
    if (h) r.setProperty('--hh', h.offsetHeight + 'px');
    if (n) r.setProperty('--nh', n.offsetHeight + 'px');
  }

  function menuFecha() { const m = $('menuConta'); if (m) m.classList.add('hide'); }

  function contaAbre(ev) {
    ev.stopPropagation();
    const m = $('menuConta');
    const estava = m.classList.contains('hide');
    menuFecha();
    if (estava) m.classList.remove('hide');
  }

  // Preenche o botão da conta e o menu (nome, perfil, tema, Configurações só para Adm).
  function desenhaConta(u) {
    $('quem').textContent = u.nome;
    $('quemP').textContent = u.perfil;
    $('bTema').innerHTML = Tema.btnHtml();
    $('bMenuCfg').classList.toggle('hide', !u.adm);
  }

  let ligado = false;
  function iniciar() {
    if (!ligado) {
      ligado = true;
      $('bConta').addEventListener('click', contaAbre);
      $('bMenuSenha').addEventListener('click', () => { menuFecha(); Conta.trocarSenha(); });
      $('bMenuCfg').addEventListener('click', () => { menuFecha(); App.ir('usuarios'); }); // abre na 1ª parte (Usuários), como hoje
      // Tema: um clique na barrinha escolhe.
      $('bTema').addEventListener('click', ev => {
        const b = ev.target.closest('[data-tema]');
        if (!b) return;
        Tema.escolhe(b.dataset.tema);
        // Redesenha a barrinha para o contorno grosso ir para o tema escolhido.
        $('bTema').innerHTML = Tema.btnHtml();
      });
      // Fecha o menu ao clicar fora dele (e fora do botão da conta).
      document.addEventListener('click', ev => {
        const m = $('menuConta');
        if (m && !m.classList.contains('hide') && !m.contains(ev.target) && !ev.target.closest('#bConta')) m.classList.add('hide');
      });
      window.addEventListener('resize', medeTopo);
      // O símbolo do topo repete a animação de entrada a cada 30 s (parada se a aba está escondida).
      setInterval(() => {
        const e = document.querySelector('.cmTopo');
        if (!e || document.hidden) return;
        e.classList.remove('cm-intro');
        void e.offsetWidth;
        e.classList.add('cm-intro');
      }, 30000);
    }
    medeTopo();
    // Refaz a animação de entrada do logo (a marca estava escondida até o login).
    const topo = document.querySelector('.cmTopo');
    if (topo) { topo.classList.remove('cm-intro'); void topo.offsetWidth; topo.classList.add('cm-intro'); }
  }

  return { iniciar, medeTopo, desenhaConta, menuFecha };
})();
