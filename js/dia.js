/* =====================================================================================
   dia.js — a tela "Dia" (gaveta → Histórico): o RESUMO DO DIA, a LISTA DO DIA e o botão
   Finalizar dia.
   O cartão "Resumo do dia" é o do sistema original (Index.html antigo: rResumo,
   copiarResumo, salvaLig, finalizarDia), com a mesma cara e o mesmo fluxo:
     • cinco quadros: Atendimentos (quem passou na lista do dia), Taps, Visitas, IPTU e
       Ligações (o campo onde a equipe digita; salva ao sair do campo);
     • "Copiar resumo": copia o texto que a equipe ENVIA todo dia (o mesmo texto do original);
     • "Finalizar dia" em vermelho, à direita.
   Embaixo vem a LISTA DO DIA (parte 5b), que é o segundo cartão do original (rDia,
   desenhaDia, diaCpf, abreBusca, opcoesOutro): filtros, o CPF de quem passou, o atendimento
   em aberto (abrir, assumir, encerrar), "Abrir" para quem espera e "Reabrir / registrar"
   para quem já foi atendido.
   O que é novo (sistema novo): depois de finalizar, uma linha mostra quem finalizou e quando
   o ajudante limpou a planilha (ele limpa em até 1 minuto), relida de 20 em 20 segundos.
   Os números vêm do banco (dia_resumo), sem nome de pessoa. A proteção de verdade é do banco
   (dia_finalizar confere a sessão e registra quem fez); esconder botão aqui é só conforto.
   ===================================================================================== */
const Dia = (() => {
  const $ = id => document.getElementById(id);
  let el = null;          // onde a tela desenha
  let r = null;           // o último dia_resumo
  let pend = null;        // atendimentos abertos que o banco devolveu no Finalizar
  let timer = null;       // acompanha a limpeza da planilha
  let carregando = false;
  let lista = null;       // o último dia_lista (a lista do dia)
  let filtro = 'todos';   // filtro da lista do dia
  let carregandoLista = false;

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
  // A hora da lista do dia: sempre no fuso de Brasília, mesmo que o navegador esteja em outro.
  function horaDe(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
  }
  function cpfMask(v) {
    const d = String(v || '').replace(/\D/g, '').slice(0, 11);
    return d.length > 9 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{1,2})/, '$1.$2.$3-$4')
      : d.length > 6 ? d.replace(/(\d{3})(\d{3})(\d{1,3})/, '$1.$2.$3')
        : d.length > 3 ? d.replace(/(\d{3})(\d{1,3})/, '$1.$2') : d;
  }
  function nrm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(); }
  function fmtT(m) {
    if (m < 60) return m + ' min';
    const h = Math.floor(m / 60), x = m % 60;
    return h + 'h' + (x ? ' ' + (x < 10 ? '0' : '') + x + 'min' : '');
  }
  function clsT(m) { return m >= 120 ? 'vm' : m >= 60 ? 'am' : ''; }
  function clsW(m) { return m >= 120 ? 'w2' : m >= 60 ? 'w1' : ''; }
  function minEsp(iso) {
    if (!iso) return null;
    const d = new Date(iso);
    if (isNaN(d.getTime())) return null;
    return Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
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
    lista = null;
    filtro = 'todos';
    el.innerHTML =
      '<div class="card" id="resumo"><p class="sub"><span class="spin"></span>Carregando o resumo…</p></div>' +
      '<div id="diaL"><div class="card"><p class="sub"><span class="spin"></span>Carregando a lista do dia…</p></div></div>';
    await carregar(false);
    await carregaLista(false);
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

    $('resAtu').onclick = () => recarregar();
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

  // =====================================================================================
  // A LISTA DO DIA (parte 5b)
  // =====================================================================================
  async function carregaLista(comBarra) {
    if (!el || carregandoLista) return;
    carregandoLista = true;
    try {
      const d = comBarra === false
        ? await BD.rpc('dia_lista')
        : await App.tarefa(() => BD.rpc('dia_lista'));
      if (d) { lista = d.itens || []; desenhaLista(); }
    } catch (erro) {
      const c = $('diaL');
      if (c && !lista) c.innerHTML = '<div class="card"><p class="sub">' + e(erro.message || String(erro)) + '</p></div>';
      else if (comBarra !== false) App.aviso(erro.message || String(erro), 'err');
    } finally {
      carregandoLista = false;
    }
  }

  /** Atendido inclui a orientação (no CONTROLE o status começa com ATENDIDO, como no antigo). */
  function at(x) { return x && (x.situacao === 'ATENDIDO' || x.situacao === 'ORIENTACAO'); }
  function statusDe(x) {
    if (x.situacao === 'AGUARDANDO') return x.classificacao || 'sem status';
    if (x.situacao === 'ORIENTACAO') return 'ATENDIDO TRIAGEM / ORIENTAÇÃO';
    // ATENDIDO e EM_ATENDIMENTO: a planilha mostra ATENDIDO desde que a pessoa é puxada.
    return 'ATENDIDO';
  }
  function porId(id) { return (lista || []).find(x => x.id === id); }

  function desenhaLista() {
    const box = $('diaL');
    if (!box || !lista) return;
    // O atalho "Lançar visita" (parte 5b): a mesma janela da tela Atendimentos.
    const btnVis = typeof Visitas !== 'undefined'
      ? '<button type="button" class="ok sm" data-visita>＋ Lançar visita</button>'
      : '';
    if (!lista.length) {
      box.innerHTML = '<div class="card">' +
        '<div class="row" style="align-items:center"><h2 style="margin:0;flex:1">Dia</h2>' + btnVis + '</div>' +
        '<p class="sub">' +
        (r && r.finalizado
          ? 'O dia já foi finalizado; a lista de hoje ficou guardada no sistema.'
          : 'Ninguém na lista do dia ainda.') +
        '</p></div>';
      box.querySelectorAll('[data-visita]').forEach(b => { b.onclick = () => Visitas.abrirLancar(); });
      return;
    }

    const ok = x =>
      filtro === 'todos' ? true :
      filtro === 'aberto' ? !!x.aberto :
      filtro === 'aguardando' ? (!at(x) && !x.aberto) :
      filtro === 'atendido' ? at(x) :
      filtro === 'sem' ? (!at(x) && !x.triado) : true;
    const it = lista.filter(ok);
    const nAb = lista.filter(x => x.aberto).length;
    const filtros = [['todos', 'Todos'], ['aberto', 'Em aberto'], ['aguardando', 'Aguardando'], ['atendido', 'Atendidos'], ['sem', 'Sem triagem']];

    box.innerHTML = '<div class="card">' +
      '<div class="row" style="align-items:center"><h2 style="margin:0;flex:1">Dia ' +
        '<span class="tg">' + lista.length + ' ' + (lista.length === 1 ? 'pessoa' : 'pessoas') + '</span>' +
        (nAb ? ' <span class="aberto am">' + nAb + ' em aberto</span>' : '') + '</h2>' + btnVis + '</div>' +
      '<div class="chips-f">' +
        '<button type="button" class="sec" data-busca title="Buscar alguém de hoje ou de antes para devolver à fila">🔎 Buscar / reabrir</button>' +
        filtros.map(f => '<button type="button" class="sec' + (filtro === f[0] ? ' on' : '') + '" data-f="' + f[0] + '">' + f[1] + '</button>').join('') +
        '<button type="button" class="sec" data-atu title="Atualizar">⟳</button>' +
      '</div>' +
      (it.length ? it.map(cardHtml).join('') : '<p class="sub">Nada neste filtro.</p>') +
      '</div>';
    ligaLista();
  }

  function cardHtml(x) {
    const ab = x.aberto;
    const mm = ab ? Math.max(0, Math.round((Date.now() - new Date(ab.desde).getTime()) / 60000)) : 0;
    const me = !at(x) && !ab ? minEsp(x.entrada) : null;
    const as = x.atendimentos || [];
    const primeira = as.length ? horaDe(as[0].inicio) : '';
    return '<div class="cd' + (!at(x) && !x.triado ? ' sem' : '') + (me != null ? ' ' + clsW(me) : '') + '">' +
      '<div class="top"><div class="inf" style="cursor:default">' +
        '<b>' + e(x.nome) +
          ' <button type="button" class="' + (x.cpf ? 'ghost' : 'sec') + ' sm" data-cpf="' + e(x.id) + '" title="' +
            (x.cpf ? 'Corrigir o CPF (aqui e no REGISTRO de hoje)' : 'Acrescentar o CPF (aqui e no REGISTRO de hoje)') + '">' +
            (x.cpf ? '✏️ CPF' : '＋ CPF') + '</button></b>' +
        '<small>' + (x.cpf ? e(cpfMask(x.cpf)) + ' · ' : '<b style="color:var(--err)">sem CPF</b> · ') +
          'chegou ' + e(horaDe(x.entrada)) + (primeira ? ' · atendimento ' + e(primeira) : '') + '</small>' +
        '<div class="chips">' +
          '<span class="tg">' + e(statusDe(x)) + '</span>' +
          (me != null ? '<span class="tp ' + clsT(me) + '">espera ' + e(fmtT(me)) + '</span>' : '') +
          (x.triado_por ? '<span class="tg pf">Triagem: ' + e(x.triado_por) + '</span>' : '') +
          (x.p ? '<span class="tg">1º: ' + e(x.p) + '</span>' : '') +
          (x.s ? '<span class="tg">2º: ' + e(x.s) + '</span>' : '') +
        '</div>' +
        (ab ? '<span class="aberto ' + clsT(mm) + '">Em aberto · ' + e(ab.servidor || '—') + ' · há ' + e(fmtT(mm)) +
          (ab.antigo ? ' · de outro dia' : '') + '</span>' : '') +
        as.map(a =>
          '<div class="et' + (a.tipo === 'PSICO' ? ' psi' : '') + '"><b>' +
            (a.tipo === 'PSICO' ? 'Psicossocial' : 'Administrativo') + '</b> · ' + e(a.servidor || '—') +
            ((a.demandas || []).length ? ': ' + e(a.demandas.join(', ')) : ' · sem demandas registradas') +
          '</div>').join('') +
      '</div></div>' +
      '<div class="acs">' + acoesHtml(x) + '</div></div>';
  }

  function acoesHtml(x) {
    if (x.aberto) {
      return x.aberto.minha
        ? '<button type="button" class="sm" data-meuab="' + e(x.aberto.id) + '">Abrir atendimento</button>'
        : '<button type="button" class="lnk sm" data-outro="' + e(x.id) + '">Atendimento de outro servidor…</button>';
    }
    return '<button type="button" class="sm sec" data-alvo="' + e(x.id) + '">' +
      (at(x) ? 'Reabrir / registrar' : 'Abrir') + '</button>';
  }

  function ligaLista() {
    const box = $('diaL');
    if (!box) return;
    box.querySelectorAll('[data-f]').forEach(b => { b.onclick = () => { filtro = b.dataset.f; desenhaLista(); }; });
    box.querySelectorAll('[data-atu]').forEach(b => { b.onclick = () => recarregar(); });
    box.querySelectorAll('[data-busca]').forEach(b => { b.onclick = () => buscaReabrir(); });
    box.querySelectorAll('[data-visita]').forEach(b => { b.onclick = () => Visitas.abrirLancar(); });
    box.querySelectorAll('[data-cpf]').forEach(b => { b.onclick = () => janelaCpf(porId(b.dataset.cpf)); });
    box.querySelectorAll('[data-meuab]').forEach(b => { b.onclick = () => App.ir('atendimento', { atdId: b.dataset.meuab }); });
    box.querySelectorAll('[data-outro]').forEach(b => { b.onclick = () => janelaOutro(porId(b.dataset.outro)); });
    box.querySelectorAll('[data-alvo]').forEach(b => {
      b.onclick = () => {
        const x = porId(b.dataset.alvo);
        if (x) (at(x) ? janelaReabrir(x) : abrirTriagem(x));
      };
    });
  }

  function abrirTriagem(x) {
    if (!x) return;
    document.body.classList.remove('drawer');
    App.ir('atendimento', { selecionada: { id: x.id, nome: x.nome, cpf: x.cpf, classificacao_id: x.classificacao_id, obs: x.obs || '' } });
  }

  // ---------- CPF de quem passou hoje ----------
  function janelaCpf(x) {
    if (!x) return;
    const j = App.janela('<h2>' + (x.cpf ? 'Corrigir' : 'Acrescentar') + ' CPF</h2>' +
      '<p class="sub"><b>' + e(x.nome) + '</b>. O CPF vai para a lista do dia e para os atendimentos de hoje dessa pessoa no REGISTRO.</p>' +
      '<label for="dcCpf">CPF</label><input id="dcCpf" inputmode="numeric" maxlength="14" value="' + e(x.cpf ? cpfMask(x.cpf) : '') + '">' +
      '<div class="acs"><button type="button" class="ok" data-ok>Gravar</button>' +
        '<button type="button" class="sec" data-n>Cancelar</button></div>');
    const c = j.el.querySelector('#dcCpf');
    c.addEventListener('input', () => { c.value = cpfMask(c.value); });
    j.el.querySelector('[data-n]').onclick = j.fechar;
    j.el.querySelector('[data-ok]').onclick = async () => {
      const d = String(c.value).replace(/\D/g, '');
      if (d.length !== 11) return App.aviso('Digite o CPF com 11 números.', 'err');
      const res = await App.tarefa(() => BD.rpc('dia_cpf', { p_chegada: x.id, p_cpf: d }));
      if (!res) return;
      j.fechar();
      App.aviso(res.mensagem || 'CPF gravado.', 'ok');
      recarregar();
    };
  }

  // ---------- atendimento em aberto de outro servidor ----------
  function janelaOutro(x) {
    if (!x || !x.aberto) return;
    const mm = Math.max(0, Math.round((Date.now() - new Date(x.aberto.desde).getTime()) / 60000));
    const j = App.janela('<h2>' + e(x.nome) + '</h2>' +
      '<p class="sub">Atendimento em aberto de <b>' + e(x.aberto.servidor || '—') + '</b> há ' + e(fmtT(mm)) + '.</p>' +
      '<div class="acs" style="flex-direction:column">' +
        '<button type="button" class="sec" data-assumir>Assumir e adicionar demandas</button>' +
        '<button type="button" class="sec" data-finalizar>Finalizar sem demanda</button>' +
        '<button type="button" class="lnk" data-n>Cancelar</button>' +
      '</div>');
    j.el.querySelector('[data-n]').onclick = j.fechar;
    j.el.querySelector('[data-assumir]').onclick = () => { j.fechar(); confirmaOutro('assumir', x); };
    j.el.querySelector('[data-finalizar]').onclick = () => { j.fechar(); confirmaOutro('finalizar', x); };
  }

  /** A confirmação digitada do original ("digite ASSUMIR/FINALIZAR"). */
  function confirmaOutro(acao, x) {
    const pal = acao === 'assumir' ? 'ASSUMIR' : 'FINALIZAR';
    const j = App.janela('<h2>' + (acao === 'assumir' ? 'Assumir atendimento' : 'Finalizar atendimento') + '</h2>' +
      '<p>' + e(x.nome) + ' está com <b>' + e((x.aberto && x.aberto.servidor) || 'outro servidor') + '</b>. ' +
        (acao === 'assumir'
          ? 'Ele passará para você e você poderá adicionar demandas.'
          : 'O atendimento será encerrado sem alterar as demandas já registradas.') + '</p>' +
      '<label for="cf">Para confirmar, digite ' + pal + '</label><input id="cf" autocomplete="off">' +
      '<div class="acs"><button type="button" class="' + (acao === 'assumir' ? '' : 'dang') + '" data-ok disabled>' +
        (acao === 'assumir' ? 'Assumir' : 'Finalizar') + '</button>' +
        '<button type="button" class="sec" data-n>Cancelar</button></div>');
    const inp = j.el.querySelector('#cf'), ok = j.el.querySelector('[data-ok]');
    inp.addEventListener('input', () => { ok.disabled = inp.value.trim().toUpperCase() !== pal; });
    j.el.querySelector('[data-n]').onclick = j.fechar;
    ok.onclick = async () => {
      const id = x.aberto.id;
      const res = acao === 'assumir'
        ? await App.tarefa(() => BD.rpc('atd_assumir', { p_atd: id }), 'Atendimento assumido.')
        : await App.tarefa(() => BD.rpc('atd_finalizar_outro', { p_atendimento: id }));
      if (!res) return;
      j.fechar();
      if (acao === 'assumir') {
        if (typeof Fila !== 'undefined' && Fila.carregar) Fila.carregar();
        App.ir('atendimento', { atdId: id });
      } else {
        App.aviso(res.mensagem || 'Atendimento encerrado.', 'ok');
        recarregar();
      }
    };
  }

  // ---------- reabrir / registrar (quem já foi atendido) ----------
  function janelaReabrir(x) {
    if (!x) return;
    Fila.classificacoes(true).then(cs => {
      const j = App.janela('<h2>Reabrir / registrar atendimento</h2>' +
        '<p class="sub"><b>' + e(x.nome) + '</b> já foi atendido(a) hoje. A pessoa volta para o FINAL da fila numa linha nova do dia; ' +
        'o atendimento anterior fica como está.</p>' +
        '<label for="rbCl">Devolver à fila como</label><select id="rbCl">' +
          cs.map(c => '<option value="' + c.id + '"' + (c.nome === 'AGUARDANDO ATENDIMENTO' ? ' selected' : '') + '>' + e(c.nome) + '</option>').join('') +
        '</select>' +
        '<div class="acs"><button type="button" class="ok" data-ok>Reabrir</button>' +
          '<button type="button" class="sec" data-n>Cancelar</button></div>');
      j.el.querySelector('[data-n]').onclick = j.fechar;
      j.el.querySelector('[data-ok]').onclick = async () => {
        const cl = Number(j.el.querySelector('#rbCl').value) || null;
        const res = await App.tarefa(() => BD.rpc('dia_reabrir', {
          p_chegada: x.id, p_classificacao: cl, p_nome: null, p_cpf: null
        }));
        if (!res) return;
        j.fechar();
        App.aviso(res.mensagem || 'Pessoa devolvida à fila.', 'ok');
        if (typeof Fila !== 'undefined' && Fila.carregar) Fila.carregar();
        // Abre a triagem da linha nova, como o selecionarDia do sistema antigo.
        abrirTriagem(res.chegada);
      };
    }).catch(() => App.aviso('Não deu para carregar as classificações.', 'err'));
  }

  // ---------- buscar / reabrir ----------
  async function buscaReabrir() {
    let cs = [];
    try { cs = await Fila.classificacoes(true); } catch (erro) { }
    const j = App.janela('<h2>Buscar e reabrir atendimento</h2>' +
      '<input id="bq" placeholder="Nome ou CPF (mínimo 3)" style="margin-bottom:8px">' +
      '<div class="acs" style="margin-top:0"><button type="button" data-b>Buscar</button>' +
        '<button type="button" class="sec" data-n>Fechar</button></div>' +
      '<label for="bst" style="display:block;margin-top:10px">Devolver à fila como</label>' +
      '<select id="bst">' +
        cs.map(c => '<option value="' + c.id + '"' + (c.nome === 'AGUARDANDO ATENDIMENTO' ? ' selected' : '') + '>' + e(c.nome) + '</option>').join('') +
      '</select><p class="sub">A pessoa volta para o final da fila.</p>' +
      '<div id="bres" style="max-height:45vh;overflow:auto"></div>', true);
    const q = j.el.querySelector('#bq');
    j.el.querySelector('[data-n]').onclick = j.fechar;

    const procurar = async () => {
      const t = q.value.trim();
      if (t.length < 3) return App.aviso('Digite pelo menos 3 letras ou 3 números do CPF.', 'err');
      const box = j.el.querySelector('#bres');
      box.innerHTML = '<p class="sub"><span class="spin"></span>Buscando…</p>';
      let h = null;
      try {
        h = await BD.rpc('historico_atendimentos', {
          p_busca: t, p_limite: 20, p_de: null, p_ate: null,
          p_so_minhas_visitas: false, p_servidor: ''
        });
      } catch (erro) {
        box.innerHTML = '<p class="sub">' + e(erro.message || String(erro)) + '</p>';
        return;
      }
      const nt = nrm(t), dt = String(t).replace(/\D/g, '');
      const casa = x => (nt.length >= 3 && nrm(x.nome).indexOf(nt) >= 0) ||
        (dt.length >= 3 && String(x.cpf || '').replace(/\D/g, '').indexOf(dt) >= 0);
      const doDia = (lista || []).filter(casa);
      const hojeIso = r && r.dia;
      const antes = ((h && h.itens) || []).filter(x => !hojeIso || x.dia !== hojeIso).filter(casa);

      const secDia = doDia.length
        ? doDia.map(x => '<div class="cd"><b>' + e(x.nome) + '</b> <small>' +
            e(x.cpf ? cpfMask(x.cpf) : 'sem CPF') + ' · ' + e(statusDe(x)) + '</small>' +
            '<div class="acs">' + (x.aberto
              ? '<span class="sub">Em atendimento agora</span>'
              : at(x)
                ? '<button type="button" class="sm" data-rb="d" data-id="' + e(x.id) + '">Devolver à fila</button>'
                : '<span class="sub">Já está na fila</span>') + '</div></div>').join('')
        : '<p class="sub">Ninguém de hoje com esse nome ou CPF.</p>';
      const secAntes = antes.length
        ? antes.map((x, k) => '<div class="cd"><b>' + e(x.nome) + '</b> <small>' +
            e(x.cpf ? cpfMask(x.cpf) : 'sem CPF') + ' · ' + e(diaBr(x.dia)) + ' · ' +
            (x.tipo === 'PSICO' ? 'Psicossocial' : 'Administrativo') + (x.servidor ? ' · ' + e(x.servidor) : '') + '</small>' +
            ((x.demandas || []).length ? '<div class="sub">' + e(x.demandas.join(', ')) + '</div>' : '') +
            '<div class="acs"><button type="button" class="sm" data-rb="r" data-k="' + k + '">Devolver à fila hoje</button></div></div>').join('')
        : '<p class="sub">Nada encontrado no histórico recente.</p>';

      box.innerHTML = '<h3>De hoje</h3>' + secDia + '<h3>Atendimentos anteriores</h3>' + secAntes;
      box.querySelectorAll('[data-rb]').forEach(b => {
        b.onclick = () => {
          const cl = Number(j.el.querySelector('#bst').value) || null;
          const x = b.dataset.rb === 'd' ? porId(b.dataset.id) : antes[Number(b.dataset.k)];
          if (x) reabrirUm(j, b.dataset.rb === 'd' ? x : null, b.dataset.rb === 'r' ? x : null, cl);
        };
      });
    };

    j.el.querySelector('[data-b]').onclick = procurar;
    q.addEventListener('keydown', ev => { if (ev.key === 'Enter') procurar(); });
    setTimeout(() => { try { q.focus(); } catch (erro) { } }, 50);
  }

  async function reabrirUm(j, doDia, anterior, cl) {
    const res = await App.tarefa(() => BD.rpc('dia_reabrir', doDia
      ? { p_chegada: doDia.id, p_classificacao: cl, p_nome: null, p_cpf: null }
      : { p_chegada: null, p_classificacao: cl, p_nome: anterior.nome, p_cpf: anterior.cpf }));
    if (!res) return;
    j.fechar();
    App.aviso(res.mensagem || 'Pessoa devolvida à fila.', 'ok');
    if (typeof Fila !== 'undefined' && Fila.carregar) Fila.carregar();
    abrirTriagem(res.chegada);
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
    await carregaLista(false);
    agenda();
  }

  /** Relê o resumo e a lista (o ⟳ e o que as outras telas chamam depois de lançar visita). */
  async function recarregar() {
    await carregar(false);
    await carregaLista(false);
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
  return { abrir, textoResumo, recarregar };
})();
