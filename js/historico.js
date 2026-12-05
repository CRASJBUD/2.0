/* =====================================================================================
   historico.js — PARTE 3e: a aba "Formulários".
   Duas coisas:
     1. gerar um formulário SEM passar pela fila (a pessoa vem pelo CPF da base);
     2. o histórico dos formulários gerados: buscar, imprimir de novo, editar e gerar de
        novo, e abrir o PDF antigo dos que vieram da base importada.
   A aparência é a do sistema atual (cartões, .frmIt, .frmTx, .frmBt, .chips-f, .filtroL).
   Os formulários em si são do motor (formularios.js): aqui só chamamos Form.abrir e
   Form.mostrarPdf. Por quê: uma aba, um arquivo — e o motor fica com o que é dele.

   Botões que esperam o banco/ajudante ficam travados com a rodinha e ignoram o 2º clique
   (o ajudante ficou rápido, e clique duplo já criou formulário repetido).
   ===================================================================================== */
const Historico = (() => {
  const e = App.esc;
  const $ = id => document.getElementById(id);

  let el = null;          // o elemento da vista
  let formaTipos = [];    // [{ fm, n }] do "Gerar formulário"
  let itens = [];         // o resultado da busca (para os botões)
  let area = '';          // '' todos · 'ADM' sem DSF · 'PSI' só DSF
  const travas = { busca: 0, acao: 0 }; // trava de tempo de 90 s (igual à do "Gerar"); 0 = livre
  let buscaDeNovo = false;              // pediram outra busca enquanto uma rodava

  const soDigitos = v => String(v || '').replace(/\D/g, '');
  function maskCpf(v) {
    const d = soDigitos(v).slice(0, 11);
    return d.length > 9 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{1,2})/, '$1.$2.$3-$4')
      : d.length > 6 ? d.replace(/(\d{3})(\d{3})(\d{1,3})/, '$1.$2.$3')
        : d.length > 3 ? d.replace(/(\d{3})(\d{1,3})/, '$1.$2') : d;
  }

  function perfil() { return String((App.ctx().usuario || {}).perfil || ''); }
  function psico() { return perfil() === 'GERAL' || perfil() === 'PSICOSSOCIAL'; }
  /** Quem vê qual formulário: GERAL tudo; OFICIAL sem DSF; PSICOSSOCIAL só DSF. */
  function pode(fm) {
    const psi = /^DSF_/.test(fm);
    const p = perfil();
    return p === 'GERAL' ? true : p === 'OFICIAL' ? !psi : psi;
  }
  const titulo = fm => (typeof Form !== 'undefined' ? Form.titulo(fm) : '');

  // =====================================================================================
  // Abrir a vista
  // =====================================================================================
  function abrir(elemento, ctx) {
    el = elemento;
    area = psico() ? '' : 'ADM'; // OFICIAL começa em Administrativo (como hoje)
    itens = [];

    el.innerHTML =
      '<div class="card"><h2>Gerar formulário</h2>' +
      '<p class="sub">Sem passar pela fila: digite o CPF (os dados da pessoa vêm da base) e escolha o formulário.</p>' +
      '<div id="fgAvulso"></div></div>' +

      '<div class="card"><h2>Formulários gerados</h2>' +
      '<p class="sub">Formulários feitos por este sistema. <b>🖨 Imprimir de novo</b> monta outra vez com os dados guardados; <b>✏️ Editar</b> abre já preenchido para corrigir e gerar um novo. Sem busca, mostra os últimos gerados.' + (psico() ? '' : ' Os DSF de cesta/fralda aparecem só para o psicossocial.') + '</p>' +
      '<div class="row"><input id="fgq" placeholder="Nome ou CPF (mín. 3) — vazio = últimos" style="margin:0">' +
      '<button type="button" id="fgBusca">Buscar</button></div>' +
      '<div class="row filtroL">' +
      '<input id="fgS" placeholder="Quem fez" style="max-width:170px">' +
      '<select id="fgK" style="max-width:240px"></select>' +
      '<label class="sub" style="margin:0">de</label><input id="fgDe" type="date" style="max-width:150px">' +
      '<label class="sub" style="margin:0">até</label><input id="fgAte" type="date" style="max-width:150px">' +
      '<button type="button" class="ghost sm" id="fgLimpa">Limpar filtros</button></div>' +
      '<div class="chips-f" id="fgA"></div></div>' +

      '<div id="fgr"></div>';

    // filtros do histórico
    $('fgBusca').onclick = () => busca($('fgBusca'));
    ['fgq', 'fgS'].forEach(k => {
      const x = $(k);
      if (x) x.addEventListener('keydown', ev => { if (ev.key === 'Enter') $('fgBusca').click(); });
    });
    $('fgDe').onchange = () => busca($('fgBusca'));
    $('fgAte').onchange = () => busca($('fgBusca'));
    $('fgLimpa').onclick = () => {
      ['fgS', 'fgK', 'fgDe', 'fgAte'].forEach(k => { const x = $(k); if (x) x.value = ''; });
      busca($('fgBusca'));
    };

    desenhaChips();
    preencheTiposFiltro();
    montaAvulso();       // o select dos formulários depende das demandas (carrega sozinho)
    busca();             // abre já com os últimos
  }

  // ---------- chips Todos / Administrativo / Psicossocial ----------
  function desenhaChips() {
    const box = $('fgA');
    if (!box) return;
    const ar = [['', 'Todos'], ['ADM', 'Administrativo']].concat(psico() ? [['PSI', 'Psicossocial']] : []);
    box.innerHTML = ar.map(a =>
      '<button type="button" class="sec' + (area === a[0] ? ' on' : '') + '" data-a="' + a[0] + '">' + a[1] + '</button>').join('');
    box.querySelectorAll('[data-a]').forEach(b => {
      b.onclick = () => { area = b.dataset.a; desenhaChips(); busca($('fgBusca')); };
    });
  }

  // ---------- o select do tipo (todos os formulários do motor; DSF só para o técnico) ----------
  function preencheTiposFiltro() {
    const sel = $('fgK');
    if (!sel || typeof Form === 'undefined') return;
    const tds = Form.tipos().filter(t => pode(t));
    sel.innerHTML = '<option value="">Todos os tipos</option>' +
      tds.map(t => '<option value="' + e(t) + '">' + e(titulo(t) || t) + '</option>').join('');
  }

  // ---------- "Gerar formulário" (o select depende das demandas) ----------
  async function montaAvulso() {
    const box = $('fgAvulso');
    if (!box) return;
    if (typeof Form === 'undefined') { box.innerHTML = '<p class="sub">O formulário não carregou. Recarregue a página.</p>'; return; }

    const d = await Fila.demandas().catch(() => []);
    const vistos = {};
    formaTipos = [];
    (d || []).forEach(m => {
      const fm = m && m.formulario;
      if (!fm || vistos[m.nome] || !titulo(fm) || !pode(fm)) return;
      vistos[m.nome] = 1;
      formaTipos.push({ fm: fm, n: m.nome });
    });
    // O Formulário de Campo não é demanda: entra sempre no fim da lista.
    if (titulo('CAMPO')) formaTipos.push({ fm: 'CAMPO', n: 'FORMULÁRIO DE CAMPO' });

    if (!formaTipos.length) {
      box.innerHTML = '<p class="sub">Nenhum formulário liberado para o seu tipo de conta.</p>';
      return;
    }
    box.innerHTML = '<div class="row"><input id="fgC" placeholder="CPF (opcional)" inputmode="numeric" maxlength="14" style="max-width:190px;margin:0">' +
      '<select id="fgT" style="margin:0;flex:1">' +
      formaTipos.map((t, i) => '<option value="' + i + '">' + e(t.n) + '</option>').join('') +
      '</select><button type="button" id="fgBt">📄 Abrir</button></div>';
    const c = $('fgC');
    c.addEventListener('input', ev => { ev.target.value = maskCpf(ev.target.value); });
    $('fgBt').onclick = () => abrirAvulso($('fgBt'));
  }

  async function abrirAvulso(b) {
    const t = formaTipos[Number($('fgT').value)];
    if (!t) return App.aviso('Escolha o formulário.', 'err');
    await comTrava(b, 'Abrindo…', async () => {
      await Form.abrir({
        form: t.fm,
        demanda: t.n,
        atendimento_id: null,
        pessoa: { nome: '', cpf: $('fgC').value },
        desc: '',
        extra: {},
        aoGerar: () => busca(),
        aoDescricao: () => { }
      });
    });
  }

  // =====================================================================================
  // Histórico
  // =====================================================================================
  async function busca(b) {
    if (!el || !$('fgr')) return;
    const fgr = $('fgr');
    await comTrava(b, 'Buscando…', async () => {
      fgr.innerHTML = '<div class="card sub"><span class="spin"></span>Carregando…</div>';
      let r;
      try {
        r = await BD.rpc('formulario_listar', {
          p_termo: ($('fgq') || {}).value || '',
          p_area: area,
          p_tipo: ($('fgK') || {}).value || '',
          p_de: ($('fgDe') || {}).value || null,
          p_ate: ($('fgAte') || {}).value || null,
          p_servidor: ($('fgS') || {}).value || ''
        });
      } catch (err) {
        fgr.innerHTML = '';
        throw err;
      }
      itens = (r && r.itens) || [];
      fgr.innerHTML = '<div class="card">' + (itens.length ? itens.map(itemHtml).join('') : '<p class="sub">Nada encontrado.</p>') + '</div>';
      fgr.querySelectorAll('[data-imp]').forEach(x => { x.onclick = () => imprimir(Number(x.dataset.imp), x); });
      fgr.querySelectorAll('[data-edit]').forEach(x => { x.onclick = () => editar(Number(x.dataset.edit), x); });
    }, 'busca');
    if (buscaDeNovo) { buscaDeNovo = false; busca(); }
  }

  /** Um formulário gerado: texto à esquerda (quebra quando é longo) e botões à direita. */
  function itemHtml(x, i) {
    const psi = /^DSF_/.test(x.tipo);
    return '<div class="cd frmIt"><div class="frmTx"><b>' + e(x.nome) + '</b> ' +
      '<span class="tg' + (psi ? ' psi' : '') + '">' + (psi ? 'Psico' : 'Adm') + '</span>' +
      '<div><small>' + e(titulo(x.tipo) || x.tipo) + ' · ' + e(x.em) + ' · ' + e(x.servidor_nome || 'sem servidor') +
      ' · ' + e(x.cpf || 'sem CPF') + '</small></div></div>' +
      '<div class="frmBt">' +
      (x.tem_dados ? '<button type="button" class="sec sm" data-imp="' + i + '">🖨 Imprimir de novo</button>' : '') +
      (x.tem_dados ? '<button type="button" class="sec sm" data-edit="' + i + '">✏️ Editar</button>' : '') +
      // Só link https (o endereço vem do banco: nada de "javascript:" num clique).
      (/^https:\/\//i.test(x.pdf_antigo || '') ? '<a class="abrir" href="' + e(x.pdf_antigo) + '" target="_blank" rel="noopener">↗ PDF antigo</a>' : '') +
      '</div></div>';
  }

  /** Imprimir de novo: o ajudante monta o PDF com o que foi guardado (nada novo é salvo). */
  async function imprimir(i, b) {
    const it = itens[i];
    if (!it || !it.tem_dados) return;
    await comTrava(b, 'Abrindo…', async () => {
      const r = await BD.ajudante('formGerar', { id: it.id });
      if (r) Form.mostrarPdf(r, (titulo(it.tipo) || it.tipo) + ' · ' + it.nome);
    });
  }

  /** Editar: carrega o formulário salvo e abre o motor já preenchido (gerar cria um novo). */
  async function editar(i, b) {
    const it = itens[i];
    if (!it || !it.tem_dados) return;
    await comTrava(b, 'Abrindo…', async () => {
      const r = await BD.rpc('formulario_carregar', { p_id: it.id });
      if (!r || !r.tipo) return App.aviso('Formulário não encontrado.', 'err');
      Form.abrir({
        form: r.tipo,
        demanda: r.demanda || titulo(r.tipo),
        atendimento_id: null,
        pessoa: { nome: r.nome, cpf: r.cpf },
        desc: '',
        extra: {},
        editar: { f: r.f, p: r.p, comp: r.comp, em: it.em },
        aoGerar: () => busca(),
        aoDescricao: () => { }
      });
    });
  }

  // =====================================================================================
  // Trava dos botões (90 s, igual à do "Gerar"): rodinha, desabilita e ignora o 2º clique.
  // =====================================================================================
  // Duas travas separadas: a da busca ('busca') e a dos botões ('acao'). Antes era uma só, e
  // um "Imprimir" clicado enquanto a lista carregava era ignorado sem aviso nenhum.
  // A busca pedida enquanto outra roda não se perde: roda de novo no fim (com os filtros novos).
  async function comTrava(b, rotulo, fn, chave) {
    chave = chave || 'acao';
    if (travas[chave] && Date.now() - travas[chave] < 90000) {
      if (chave === 'busca') buscaDeNovo = true;
      else App.aviso('Aguarde: ainda abrindo o anterior.', 'err');
      return;
    }
    travas[chave] = Date.now();
    const txt = b ? b.innerHTML : '';
    if (b) { b.disabled = true; b.innerHTML = '<span class="spin"></span>' + App.esc(rotulo || 'Aguarde…'); }
    try { await App.tarefa(fn); }
    finally {
      travas[chave] = 0;
      if (b && b.isConnected) { b.disabled = false; b.innerHTML = txt; }
    }
  }

  // menu: false = fora da barra de abas; abre pela gaveta → Histórico → Formulários (como hoje).
  App.registrar({ id: 'formularios', titulo: 'Formulários', pode: () => true, abrir: abrir, menu: false });
  return { abrir };
})();
