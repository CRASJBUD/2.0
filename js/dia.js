/* =====================================================================================
   dia.js — a tela "Dia" (gaveta → Histórico): o RESUMO DO DIA e o botão Finalizar dia.
   É o cartão "Resumo do dia" do sistema original (Index.html antigo: rResumo, copiarResumo,
   salvaLig, finalizarDia), com a mesma cara e o mesmo fluxo:
     • cinco quadros: Atendimentos (quem passou na lista do dia), Taps, Visitas, IPTU e
       Ligações (o campo onde a equipe digita; salva ao sair do campo);
     • "Copiar resumo": copia o texto que a equipe ENVIA todo dia (o mesmo texto do original);
     • "Finalizar dia" em vermelho, à direita.
   O que é novo (sistema novo): depois de finalizar, uma linha mostra quem finalizou e quando o
   ajudante limpou a planilha (ele limpa em até 1 minuto), relida de 20 em 20 segundos.
   Os números vêm do banco (dia_resumo), sem nome de pessoa. A proteção de verdade é do banco
   (dia_finalizar confere a sessão e registra quem fez); esconder botão aqui é só conforto.
   (Revisão do Claude, 05/12/2026: a 1ª versão tinha outra cara e não tinha o "Copiar resumo";
   o Irving pediu o fluxo do original.)
   ===================================================================================== */
const Dia = (() => {
  const $ = id => document.getElementById(id);
  let el = null;          // onde a tela desenha
  let r = null;           // o último dia_resumo
  let pend = null;        // atendimentos abertos que o banco devolveu no Finalizar
  let timer = null;       // acompanha a limpeza da planilha
  let carregando = false;

  const e = s => App.esc(s);
  const p2 = n => ('0' + n).slice(-2);

  // 'aaaa-mm-dd' → 'dd/mm/aaaa' (sem depender do fuso do navegador).
  function diaBr(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? m[3] + '/' + m[2] + '/' + m[1] : String(iso || '');
  }
  function horaBr(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d.getTime()) ? '' : p2(d.getHours()) + ':' + p2(d.getMinutes());
  }
  // Próximo dia útil (seg a sex), só para o texto da confirmação. O banco manda o dele no fim.
  function proxUtil(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    if (!m) return '';
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
    do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6);
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  }

  /** O texto do "Copiar resumo" — IGUAL ao do sistema original (a equipe manda esse texto). */
  function textoResumo(x, lig) {
    return '📋 Resumo do dia — ' + diaBr(x.dia) + '\n\n' +
      'Atendimentos: ' + (x.pessoas || 0) + '\n' +
      'Taps: ' + (x.taps || 0) + '\n' +
      'Visitas: ' + (x.visitas || 0) + '\n' +
      'IPTU: ' + (x.iptu || 0) + '\n' +
      'Ligações: ' + (lig || 0);
  }

  // Copia para a área de transferência. Navegador antigo (ou sem permissão): o jeito velho,
  // com um campo escondido — como o "copia" do sistema original.
  function copia(t) {
    const velho = () => {
      try {
        const a = document.createElement('textarea');
        a.value = t; a.style.position = 'fixed'; a.style.opacity = '0';
        document.body.appendChild(a); a.select();
        const ok = document.execCommand('copy');
        a.remove();
        return ok;
      } catch (erro) { return false; }
    };
    return new Promise(res => {
      try { navigator.clipboard.writeText(t).then(() => res(true), () => res(velho())); }
      catch (erro) { res(velho()); }
    });
  }

  // ---------- abrir ----------
  async function abrir(elemento) {
    el = elemento;
    r = null;
    pend = null;
    el.innerHTML = '<div class="card" id="resumo"><p class="sub"><span class="spin"></span>Carregando o resumo…</p></div>';
    await carregar(false);
    agenda();
  }

  // ---------- carregar e desenhar ----------
  async function carregar(comBarra) {
    if (!el || carregando) return;
    carregando = true;
    try {
      const novo = comBarra === false
        ? await BD.rpc('dia_resumo')
        : await App.tarefa(() => BD.rpc('dia_resumo'));
      if (novo) { r = novo; desenha(); }
    } catch (erro) {
      const c = $('resumo');
      if (c && !r) c.innerHTML = '<p class="sub">' + e(erro.message || String(erro)) + '</p>';
      else if (comBarra !== false) App.aviso(erro.message || String(erro), 'err');
    } finally {
      carregando = false;
    }
  }

  function desenha() {
    const c = $('resumo');
    if (!c || !r) return;
    // O campo das ligações não é redesenhado enquanto a pessoa digita nele.
    const inpAntes = $('lig');
    if (inpAntes && document.activeElement === inpAntes) { desenhaEstado(); return; }

    c.innerHTML =
      '<div class="row"><h2 style="margin:0;flex:1">Resumo do dia · ' + e(diaBr(r.dia)) + '</h2>' +
        '<button type="button" class="sec sm" id="resAtu" title="Atualizar">⟳</button></div>' +
      '<div class="resT">' +
        '<div class="tile"><b>' + e(r.pessoas || 0) + '</b><span>Atendimentos</span></div>' +
        '<div class="tile"><b>' + e(r.taps || 0) + '</b><span>Taps</span></div>' +
        '<div class="tile"><b>' + e(r.visitas || 0) + '</b><span>Visitas</span></div>' +
        '<div class="tile"><b>' + e(r.iptu || 0) + '</b><span>IPTU</span></div>' +
        '<div class="tile"><input id="lig" type="number" min="0" max="9999" value="' + e(r.ligacoes || 0) + '" ' +
          'title="Digite e saia do campo para salvar"><span>Ligações</span></div>' +
      '</div>' +
      '<div class="acs"><button type="button" class="sec" style="flex:0 0 auto" id="resCopia">Copiar resumo</button>' +
        '<span style="flex:1"></span>' +
        '<button type="button" class="vermelho" style="flex:0 0 auto" id="resFim" ' +
          'title="Grava o TAP do dia, limpa o CONTROLE e passa para o próximo dia útil (tudo fica guardado)">Finalizar dia</button></div>' +
      '<div id="diaEst"></div>';

    $('resAtu').onclick = () => carregar(true);
    $('resCopia').onclick = () => {
      const lig = parseInt(($('lig') || {}).value, 10) || 0;
      copia(textoResumo(r, lig)).then(ok => App.aviso(ok ? 'Resumo copiado.' : 'Não consegui copiar automaticamente.', ok ? 'ok' : 'err'));
    };
    $('resFim').onclick = () => finalizar(false);
    const inp = $('lig');
    inp.addEventListener('change', () => salvarLig(inp.value));
    inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); inp.blur(); } });
    desenhaEstado();
  }

  /** A linha embaixo dos botões: atendimentos abertos (no Finalizar) ou o estado da limpeza. */
  function desenhaEstado() {
    const d = $('diaEst');
    if (!d || !r) return;
    if (pend && pend.length) {
      d.innerHTML = '<div class="diaPend"><b>Ainda há ' + pend.length + ' atendimento(s) em aberto:</b><ul>' +
        pend.map(n => '<li>' + e(n) + '</li>').join('') + '</ul>' +
        '<p class="sub">Eles serão finalizados SEM demandas, com a observação de que não foram finalizados por quem atendia. Quem finalizar fica registrado.</p>' +
        '<div class="acs"><button type="button" class="vermelho" data-forcar>Finalizar mesmo assim</button>' +
        '<button type="button" class="sec" data-cancelar>Cancelar</button></div></div>';
      d.querySelector('[data-forcar]').onclick = () => finalizar(true);
      d.querySelector('[data-cancelar]').onclick = () => { pend = null; desenhaEstado(); };
      return;
    }
    if (!r.finalizado) { d.innerHTML = ''; return; }
    const p = ['Finalizado às ' + horaBr(r.finalizado_em) + ' por ' + e(r.finalizado_por || '—') +
      (r.forcado ? ' (com atendimento aberto)' : '') + '.'];
    if (r.limpo_em) {
      p.push('Planilha limpa às ' + horaBr(r.limpo_em) +
        (r.tap === null || r.tap === undefined ? '' : ' · TAP ' + e(r.tap)) + '.');
    } else {
      p.push('<span class="spin"></span>Planilha: aguardando a cópia (o ajudante limpa em até 1 minuto, no horário de expediente).');
    }
    d.innerHTML = '<div class="diaEst">' + p.map(x => '<p>' + x + '</p>').join('') +
      (r.erro ? '<p class="diaErro">TAP: ' + e(r.erro) + '</p>' : '') + '</div>';
  }

  // ---------- ações ----------
  async function salvarLig(n) {
    const v = Math.max(0, Math.min(9999, parseInt(n, 10) || 0));
    const inp = $('lig');
    if (inp) inp.value = String(v);
    // Sem barra de carregando de propósito: é um número da equipe, não pode travar a tela.
    try {
      const res = await BD.rpc('dia_ligacoes', { p_n: v });
      if (r) r.ligacoes = res && res.ligacoes !== undefined ? res.ligacoes : v;
      App.aviso('Ligações salvas.', 'ok');
    } catch (erro) { App.aviso(erro.message || String(erro), 'err'); }
  }

  async function finalizar(forcar) {
    if (!r) return;
    if (!forcar) {
      // O mesmo aviso do original, com o que mudou: os dados ficam guardados no banco.
      const ok = await App.confirmar('FINALIZAR O DIA? A lista de hoje será apagada da planilha (colunas C a J) e a data ' +
        'trocada para o próximo dia útil (' + diaBr(proxUtil(r.dia)) + '). Tudo fica guardado no sistema.',
        'Finalizar o dia', true);
      if (!ok) return;
    }

    const res = await App.tarefa(() => BD.rpc('dia_finalizar', { p_forcar: !!forcar }));
    if (!res) return;

    // O banco devolveu a lista de abertos: é só o aviso para conferir (nada foi finalizado).
    if (res.pendentes && res.pendentes.length) { pend = res.pendentes; desenhaEstado(); return; }

    pend = null;
    App.aviso(res.mensagem || 'Dia finalizado.', 'ok');
    await carregar(false);
    agenda();
  }

  // ---------- acompanhar a limpeza da planilha ----------
  // Enquanto o dia está finalizado e o ajudante ainda não limpou, relê o resumo de 20 em 20 s.
  // Para sozinho quando a pessoa sai da tela (o App sabe qual tela está aberta).
  function agenda() {
    if (timer) { clearInterval(timer); timer = null; }
    if (!r || !r.finalizado || r.limpo_em) return;
    timer = setInterval(() => {
      if (App.atual() !== 'dia') { clearInterval(timer); timer = null; return; }
      if (r && r.finalizado && !r.limpo_em) carregar(false);
      else { clearInterval(timer); timer = null; }
    }, 20000);
  }

  App.registrar({ id: 'dia', titulo: 'Dia', pode: () => true, abrir: abrir, menu: false });
  return { abrir, textoResumo };
})();
