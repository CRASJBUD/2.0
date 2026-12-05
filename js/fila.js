/* =====================================================================================
   fila.js — a fila do dia (gaveta à esquerda), bolha de adicionar, ordem e tempo real.
   Igual à de hoje: tira fina (66px), ao abrir a bolha de adicionar, as abas por área e os
   cartões. Clicar num cartão abre a triagem na área principal (o atendimento.js desenha).
   Regras de negócio ficam no banco (07-fila.sql); aqui a tela só mostra e chama.
   ===================================================================================== */
const Fila = (() => {
  const e = App.esc;
  const $ = id => document.getElementById(id);

  let dados = null;         // o que fila_hoje() devolveu
  let filtro = 'todos';     // 'tri' | 'adm' | 'psico' | 'todos' | 'ab' (Abertos)
  let la = true;            // lista aberta (o botão "＋ Ver fila" recolhe)
  let canal = null;         // assinatura do tempo real
  let _class = null, _dem = null;

  // ---------- utilidades ----------
  function soDigitos(s) { return String(s || '').replace(/\D/g, ''); }
  function cpfMascara(s) {
    s = soDigitos(s);
    return s.length === 11 ? s.slice(0, 3) + '.' + s.slice(3, 6) + '.' + s.slice(6, 9) + '-' + s.slice(9) : s;
  }
  function maskCpf(v) { const d = soDigitos(v).slice(0, 11); return d.length > 9 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{1,2})/, '$1.$2.$3-$4') : d.length > 6 ? d.replace(/(\d{3})(\d{3})(\d{1,3})/, '$1.$2.$3') : d.length > 3 ? d.replace(/(\d{3})(\d{1,3})/, '$1.$2') : d; }
  function nrm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(); }
  // tempo de espera: minutos até 1h; depois em horas. amarelo > 1h, vermelho > 2h.
  function fmtT(m) { if (m < 60) return m + ' min'; const h = Math.floor(m / 60), r = m % 60; return h + 'h' + (r ? ' ' + (r < 10 ? '0' : '') + r + 'min' : ''); }
  function clsT(m) { return m >= 120 ? 'vm' : m >= 60 ? 'am' : ''; }
  // Hora de chegada no horário de Brasília. O banco manda a data em UTC ("…T13:05…+00:00"):
  // cortar o texto mostraria 3 h a mais.
  function horaDe(t) { if (!t) return ''; const d = new Date(t); return isNaN(d) ? '' : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }); }
  function clsW(m) { return m >= 120 ? 'w2' : m >= 60 ? 'w1' : ''; }

  // Espera a pessoa parar de digitar por "ms" antes de chamar fn. pendente()/cancelar() deixam
  // um botão gravar na hora (a triagem usa isto, no atendimento.js).
  function debounce(fn, ms) {
    let t = null;
    const f = function () { const a = arguments; clearTimeout(t); t = setTimeout(() => { t = null; fn.apply(null, a); }, ms); };
    f.pendente = () => t !== null;
    f.cancelar = () => { clearTimeout(t); t = null; };
    return f;
  }

  // ---------- listas (classificações e demandas), carregadas uma vez ----------
  async function classificacoes(soEspera) {
    if (!_class) {
      const r = await BD.cli.from('classificacoes').select('*').order('ordem');
      if (r.error) throw BD.traduz(r.error);
      _class = r.data || [];
    }
    return _class.filter(c => c.ativa && (!soEspera || c.espera));
  }
  async function demandas() {
    if (!_dem) {
      const r = await BD.cli.from('demandas').select('*').order('ordem');
      if (r.error) throw BD.traduz(r.error);
      _dem = r.data || [];
    }
    return _dem;
  }

  // ---------- fila do dia ----------
  let carregando = false;
  async function carregar() {
    if (carregando) return;
    carregando = true;
    try {
      dados = await BD.rpc('fila_hoje');
      desenhar();
    } catch (erro) {
      App.logErro('fila:carregar', erro.message || String(erro));
    } finally {
      carregando = false;
    }
  }

  function desenhar() {
    if (!dados) return;
    pintaEspera();
    rTira();
    desenhaPtabs();
    desenhaLista();
    desenhaFaixa();
  }

  // Cor da gaveta/tira pelo tempo de espera (amarelo/vermelho).
  function pintaEspera() {
    const itens = dados.itens || [];
    let am = false, vm = false;
    itens.forEach(i => { if (i.espera_min >= 120) vm = true; else if (i.espera_min >= 60) am = true; });
    const w = vm ? 'vm' : am ? 'am' : '';
    const tira = $('filaTira');
    tira.classList.toggle('w-am', am && !vm);
    tira.classList.toggle('w-vm', vm);
    const painel = $('filaPainel');
    painel.classList.toggle('w-am', am && !vm);
    painel.classList.toggle('w-vm', vm);
    const b = $('bFila');
    b.classList.toggle('w-am', am && !vm); b.classList.toggle('w-vm', vm);
    b.textContent = 'Fila (' + (dados.resumo ? dados.resumo.total || 0 : 0) + ')';
    dados.cor = w;
  }

  // ---------- tira (painel encolhido): contadores, clicando abre já filtrado ----------
  function rTira() {
    const ti = $('filaTira');
    if (!ti || !dados) return;
    const R = dados.resumo || {}, it = dados.itens || [], ab = dados.emAtendimento || [];
    const grp = { tri: it.filter(x => !x.triado), adm: it.filter(x => x.tipo === 'ADM'), psico: it.filter(x => x.tipo === 'PSICO'), todos: it };
    const dot = k => { const c = grp[k].map(x => clsT(x.espera_min)); return c.includes('vm') ? '<i class="ndot vm" title="Espera acima do limite"></i>' : c.includes('am') ? '<i class="ndot am" title="Espera longa"></i>' : ''; };
    ti.innerHTML = [['tri', 'Tri.', R.semTriagem], ['adm', 'Adm.', R.adm], ['psico', 'Psico', R.psico], ['todos', 'Todos', R.total], ['ab', 'Abert.', ab.length]]
      .map(t => '<button type="button" class="' + (filtro === t[0] ? 'on' : '') + '" data-tira="' + t[0] + '" title="' + (t[0] === 'ab' ? 'Em atendimento agora' : t[1]) + '">' + (t[0] === 'ab' ? '' : dot(t[0])) + '<b>' + t[2] + '</b><span>' + t[1] + '</span></button>').join('');
    ti.querySelectorAll('[data-tira]').forEach(b => b.addEventListener('click', () => abreFila(b.dataset.tira)));
    ti.className = dados.cor ? 'w-' + dados.cor : '';
  }

  function abreFila(k) {
    if (k) { filtro = k; }
    document.body.classList.add('drawer');
    desenhaPtabs();
    desenhaLista();
  }

  // ---------- abas por área ----------
  function desenhaPtabs() {
    const el = $('ptabs');
    if (!el) return;
    const R = dados.resumo || {}, it = dados.itens || [], ab = dados.emAtendimento || [];
    const grp = { tri: it.filter(x => !x.triado), adm: it.filter(x => x.tipo === 'ADM'), psico: it.filter(x => x.tipo === 'PSICO'), todos: it };
    const dot = k => { const c = grp[k].map(x => clsT(x.espera_min)); return c.includes('vm') ? '<i class="ndot vm" title="Espera acima do limite"></i>' : c.includes('am') ? '<i class="ndot am" title="Espera longa"></i>' : ''; };
    el.innerHTML = [['tri', 'Triagem', R.semTriagem], ['adm', 'Adm.', R.adm], ['psico', 'Psico', R.psico], ['todos', 'Todos', R.total], ['ab', 'Abertos', ab.length]]
      .map(t => '<div class="tile' + (filtro === t[0] ? ' on' : '') + '" data-p="' + t[0] + '" title="' + (t[0] === 'adm' ? 'Administrativo' : t[0] === 'psico' ? 'Psicossocial' : t[0] === 'ab' ? 'Em atendimento agora' : t[1]) + '">' + (t[0] === 'ab' ? '' : dot(t[0])) + '<b>' + t[2] + '</b><span>' + t[1] + '</span></div>').join('');
    el.querySelectorAll('[data-p]').forEach(b => b.addEventListener('click', () => { filtro = b.dataset.p; desenhaPtabs(); desenhaLista(); rTira(); }));
  }

  function filtraLista() {
    const it = dados.itens || [];
    return it.filter(i =>
      filtro === 'tri' ? !i.triado :
      filtro === 'adm' ? i.tipo === 'ADM' :
      filtro === 'psico' ? i.tipo === 'PSICO' : true);
  }

  // ---------- cartões ----------
  // Faixa de prioridade no topo do card: [texto, classe]. Lê a classificação da triagem.
  function prioDe(x) {
    if (!x.triado) return ['Sem triagem', 'p-sem'];
    const n = nrm(x.classificacao);
    if (x.no_fim) return ['Reunião', 'p-reu'];
    if (x.primeiro) return ['Agendado', 'p-ag'];
    const pf = n.includes('80+') ? '80+' : n.includes('60+') ? '60+' : n.includes('GESTANTE') ? 'Gestante / criança de colo' : n.includes('PCD') ? 'PCD' : n.includes('AUTISTA') ? 'Autista' : '';
    if (pf) return ['Preferencial · ' + pf, 'p-pf'];
    if (n.includes('LIBRAS')) return ['Libras', 'p-ag'];
    return ['Comum', 'p-com'];
  }

  function cardFila(x, i) {
    const me = x.espera_min;
    const pr = prioDe(x);
    const sel = (typeof Atendimento !== 'undefined' && Atendimento.selecionadaId && Atendimento.selecionadaId() === x.id);
    // "em triagem com fulano": quem está com a triagem desta chegada aberta agora (presença do tempo real).
    x.emTriagem = outrosEm(x.id);
    return '<div class="cd' + (x.triado ? '' : ' sem') + ' ' + clsW(me) + (sel ? ' sel' : '') + '" draggable="true" data-id="' + e(x.id) + '" title="Chegou às ' + e(horaDe(x.entrada)) +(x.obs ? ' · tem observação da triagem' : '') + '">' +
      '<div class="prio ' + pr[1] + ' drag"><span class="pp">' + e(pr[0]) + '</span><span class="pt">' + (x.tipo === 'PSICO' ? 'Psico' : 'Adm') + '</span>' +
      (me != null ? '<span class="pe ' + clsT(me) + '">⏱ ' + e(fmtT(me)) + '</span>' : '') + '<span class="pg" title="Arraste por esta faixa para mudar a ordem">⋮⋮</span></div>' +
      '<div class="top"><div class="pos">' + e(x.posicao) + '</div><div class="inf" data-sel="' + e(x.id) + '"><b>' + e(x.nome) + '</b>' +
      '<small class="cpfL ' + (x.cpf ? '' : 'nada') + '">' + (x.cpf ? e(cpfMascara(x.cpf)) : 'sem CPF') + (x.obs ? ' · 📝' : '') + '</small>' +
      (x.emTriagem && x.emTriagem.length ? '<small class="triL">em triagem com ' + x.emTriagem.map(e).join(', ') + '</small>' : '') +
      '</div></div></div>';
  }

  function desenhaLista() {
    const el = $('prox');
    if (!el) return;
    $('bAuto').classList.toggle('hide', !dados.manual || !la);
    // Abertos: no lugar da fila, mostra quem está sendo atendido agora.
    if (filtro === 'ab') {
      const ab = dados.emAtendimento || [];
      el.innerHTML = ab.length ? ab.map(x => {
        const mm = Math.max(0, Math.round((Date.now() - new Date(x.desde).getTime()) / 60000));
        return '<div class="cd at"><b>' + e(x.nome) + '</b>' +
          '<div class="chips"><span class="aberto ' + clsT(mm) + '">' + e(x.servidor) + ' · há ' + e(fmtT(mm)) + '</span></div>' +
          (x.minha ? '<div class="acs"><button type="button" class="sm" data-meuab="' + e(x.id) + '">Abrir</button></div>'
            : '<button type="button" class="sec sm" data-assumir="' + e(x.id) + '">Assumir</button>') + '</div>';
      }).join('') : '<p class="sub">Ninguém em atendimento agora.</p>';
      el.querySelectorAll('[data-meuab]').forEach(b => b.onclick = () => App.ir('atendimento', { atdId: b.dataset.meuab }));
      el.querySelectorAll('[data-assumir]').forEach(b => b.onclick = () => assumir(b.dataset.assumir));
      return;
    }
    const lst = filtraLista();
    if (la) {
      el.innerHTML = lst.length ? '<div id="lista">' + lst.map((x, i) => cardFila(x, i)).join('') + '</div>' : '<p class="sub">Ninguém aguardando neste tipo.</p>';
      el.querySelectorAll('[data-sel]').forEach(b => b.onclick = () => selecionar(b.dataset.sel));
      ligaArrastar(el.querySelector('#lista') || el);
      $('bLista').innerHTML = '－ Recolher';
    } else {
      const x = lst[0];
      el.innerHTML = x ? cardFila(x, 0) : '<p class="sub">Ninguém aguardando neste tipo.</p>';
      if (x) { el.querySelector('[data-sel]').onclick = () => selecionar(x.id); ligaArrastar(el); }
      $('bLista').innerHTML = '＋ Ver fila <span class="bdg">' + lst.length + '</span>';
    }
  }

  function toggleLista() { la = !la; try { localStorage.setItem('cras_fila_lista', la ? '1' : '0'); } catch (e2) { } desenhaLista(); }

  // ---------- selecionar (abre a triagem na área principal) ----------
  function selecionar(id) {
    const x = (dados.itens || []).find(i => i.id === id);
    if (!x) return;
    document.body.classList.remove('drawer');
    App.ir('atendimento', { selecionada: x });
  }

  // ---------- ações ----------
  async function atender(id) {
    const r = await App.tarefa(() => BD.rpc('atd_puxar', { p_chegada: id }), 'Atendimento aberto.');
    if (r) { await carregar(); App.ir('atendimento'); }
  }
  async function assumir(id) {
    const r = await App.tarefa(() => BD.rpc('atd_assumir', { p_atd: id }), 'Atendimento assumido.');
    if (r) { await carregar(); App.ir('atendimento'); }
  }
  // Excluir da fila (chamado pela triagem, no atendimento.js).
  async function excluir(id) {
    const item = (dados.itens || []).find(i => i.id === id);
    const nome = item ? item.nome : '';
    const motivo = await new Promise(ok => {
      const j = App.janela('<h2>Excluir ' + e(nome) + ' da fila</h2>' +
        '<label for="xMotivo">Motivo (opcional)</label><input id="xMotivo" placeholder="desistiu, duplicada, engano…">' +
        '<div class="row fim"><button type="button" class="sec" data-n>Cancelar</button><button type="button" class="dang" data-s>Excluir</button></div>');
      j.el.querySelector('[data-n]').onclick = () => { j.fechar(); ok(null); };
      j.el.querySelector('[data-s]').onclick = () => { const m = j.el.querySelector('#xMotivo').value.trim(); j.fechar(); ok(m); };
    });
    if (motivo === null) return false;
    const r = await App.tarefa(() => BD.rpc('fila_excluir', { p_chegada: id, p_motivo: motivo }));
    if (r) { carregar(); return true; }
    return false;
  }

  // ---------- ordem manual (arrastar e soltar) ----------
  // Só se arrasta no filtro "Todos": com filtro, a lista na tela é parcial e a ordem mandada ao banco sairia errada.
  let arrastando = null;
  function ligaArrastar(listaEl) {
    listaEl = listaEl || $('prox');
    const raiz = $('prox');
    if (!listaEl || !raiz) return;
    const cards = listaEl.querySelectorAll('.cd[draggable]');
    // Também só com a lista aberta: recolhida, só aparece 1 cartão, e o "soltar" mandaria ao banco uma ordem
    // com uma pessoa só (o banco ligaria a ordem manual e o resto da fila ficaria sem posição).
    if (filtro !== 'todos' || !la) { cards.forEach(cd => cd.setAttribute('draggable', 'false')); return; }
    // O "soltar" é ligado UMA vez só no #prox (que não é recriado): a lista é redesenhada a cada
    // mudança da fila (tempo real), e ligar de novo a cada desenho mandava dezenas de pedidos iguais.
    if (!raiz.dataset.arrastarLigado) {
      raiz.dataset.arrastarLigado = '1';
      raiz.addEventListener('dragend', async () => {
        if (filtro !== 'todos' || !la) return;
        const ids = Array.from(raiz.querySelectorAll('.cd')).map(c => c.dataset.id);
        const original = (dados.itens || []).map(i => i.id);
        if (ids.join() === original.join()) return;
        const r = await App.tarefa(() => BD.rpc('fila_ordem', { p_ids: ids }));
        if (r) { dados = r; desenhar(); } else desenhar();
      });
    }
    cards.forEach(cd => {
      cd.addEventListener('dragstart', ev => { arrastando = cd; cd.classList.add('arrastando'); ev.dataTransfer.effectAllowed = 'move'; });
      cd.addEventListener('dragend', () => { cd.classList.remove('arrastando'); arrastando = null; });
      cd.addEventListener('dragover', ev => {
        ev.preventDefault();
        const alvo = ev.target.closest('.cd');
        if (arrastando && alvo && alvo !== arrastando) {
          const box = alvo.getBoundingClientRect();
          const meio = box.top + box.height / 2;
          listaEl.insertBefore(arrastando, ev.clientY < meio ? alvo : alvo.nextSibling);
        }
      });
      cd.addEventListener('drop', ev => { ev.preventDefault(); });
    });
  }

  // ---------- bolha de adicionar ----------
  function toggleAdd() {
    const b = $('bolha');
    const abrir = b.classList.contains('hide');
    b.classList.toggle('hide', !abrir);
    if (abrir) { $('cpf').focus(); armaBolha(); }
    else { clearTimeout(bolT); clearTimeout(bolL); }
  }
  // Fecha sozinha depois de 30 s parada; limpa o que foi digitado depois de 2 min parada.
  let bolT = null, bolL = null;
  function armaBolha() { clearTimeout(bolT); clearTimeout(bolL); bolT = setTimeout(() => $('bolha').classList.add('hide'), 30000); bolL = setTimeout(limpaBolha, 120000); }
  function limpaBolha() {
    clearTimeout(bolL);
    ['nome', 'cpf'].forEach(k => { const el = $(k); if (el) { el.value = ''; el.dataset.auto = ''; el.dataset.ult = ''; } });
    const n = $('ncl'); if (n) n.value = '';
    const od = $('nobsD'); if (od) od.open = false;
    const ob = $('nobs'); if (ob) ob.value = '';
    const h = $('cpfH'); if (h) h.textContent = '';
  }
  // CPF primeiro: com 11 números, procura o nome (base de pessoas) e preenche o campo do nome
  // se ele estiver vazio ou tiver sido preenchido por esta mesma busca (data-auto).
  async function cpfBusca() {
    const c = $('cpf'), nEl = $('nome'), h = $('cpfH');
    const d = soDigitos(c.value);
    if (h) h.textContent = '';
    if (d.length !== 11 || d === c.dataset.ult) return;
    c.dataset.ult = d;
    const v = nEl.value.trim();
    if (v && !/^SEM NOME/i.test(v) && !nEl.dataset.auto && /\s/.test(v)) return;
    if (h) h.textContent = 'Procurando o nome…';
    const p = await BD.rpc('pessoa_por_cpf', { p_cpf: d }).catch(() => null);
    if (soDigitos(c.value) !== d) return;
    if (p && p.nome) { nEl.value = p.nome; nEl.dataset.auto = '1'; if (h) h.textContent = '✔ Nome encontrado na base de pessoas.'; }
    else if (h) h.textContent = 'CPF não encontrado na base: digite o nome.';
  }
  // acao: '' = só coloca na fila · 'ATENDER' = coloca e já abre o atendimento · 'ORIENT' = registra como orientação.
  async function addNome(acao, conf) {
    acao = acao || '';
    const nm = $('nome').value.trim() || $('cpf').value.trim();
    if (acao === 'ORIENT' && !conf && !(await App.confirmar('Registrar ' + (nm || 'esta pessoa') + ' como ORIENTAÇÃO?\nNão entra na fila: fica como ATENDIDO TRIAGEM / ORIENTAÇÃO e vai para o REGISTRO como ORIENTAÇÕES TRIAGEM (atendimento administrativo seu). A observação vai junto.', 'Registrar orientação'))) return;
    const d = { nome: $('nome').value.trim(), cpf: soDigitos($('cpf').value), classificacao: $('ncl').value ? Number($('ncl').value) : null, obs: $('nobs').value.trim() };
    if (!d.nome && !d.cpf) return App.aviso('Digite o nome (ou o CPF de alguém já cadastrado).', 'err');
    if (d.cpf && d.cpf.length !== 11) return App.aviso('O CPF precisa ter 11 números. Deixe em branco se não souber.', 'err');
    let r;
    try {
      r = await BD.rpc('fila_adicionar', { p_nome: d.nome, p_cpf: d.cpf || null, p_classificacao: d.classificacao, p_obs: d.obs || null, p_acao: acao, p_confirmar: !!conf });
    } catch (erro) { return App.aviso(erro.message, 'err'); }
    if (r && r.duplicado) {
      if (await App.confirmar(r.mensagem, 'Adicionar mesmo assim')) return addNome(acao, true);
      return;
    }
    App.aviso(r.mensagem, 'ok');
    limpaBolha();
    await carregar();
    if (acao === 'ATENDER') App.ir('atendimento');
    $('cpf').focus();
  }

  // ---------- faixa amarela (#meuAb) ----------
  function desenhaFaixa(meu) {
    const f = $('meuAb');
    if (!f) return;
    if (!meu) meu = ((dados && dados.emAtendimento) || []).filter(a => a.minha);
    f.classList.toggle('hide', !meu.length);
    if (!meu.length) { f.innerHTML = ''; return; }
    const m = meu[0];
    const min = Math.max(0, Math.round((Date.now() - new Date(m.desde).getTime()) / 60000));
    const aqui = App.atual() === 'atendimento' && typeof Atendimento !== 'undefined' && Atendimento.ativoId() === m.id;
    f.innerHTML = '<span style="flex:1">' + (aqui ? 'Em atendimento' : 'Você tem um atendimento aberto com') + ' <b>' + e(m.nome) + '</b> · há ' + e(fmtT(min)) +
      (meu.length > 1 ? ' · e mais ' + (meu.length - 1) : '') + '</span>' +
      (aqui ? '' : '<button type="button" class="sm" data-meuab="' + e(m.id) + '">Abrir</button>');
    const b = f.querySelector('[data-meuab]');
    if (b) b.onclick = () => App.ir('atendimento', { atdId: b.dataset.meuab });
  }
  // O "há X min" anda sozinho, mesmo sem a fila mudar.
  setInterval(() => { if (dados) desenhaFaixa(); }, 60000);

  // ---------- tempo real ----------
  function assinar() {
    if (canal) return;
    canal = BD.cli.channel('fila')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fila_sinal' }, () => {
        if (document.body.classList.contains('ok-fila') || $('prox')) carregar();
      })
      .subscribe();
  }

  // ---------- "em triagem com fulano" (presença do tempo real) ----------
  // Cada tela aberta avisa no canal 'em-triagem' qual chegada está triando agora (ou nenhuma).
  // Não grava nada no banco: quando a pessoa fecha a página ou cai a internet, o Supabase tira
  // a presença sozinho. Serve para duas pessoas não triarem a mesma chegada ao mesmo tempo.
  let presenca = null, presOk = false, presQuero = null, presMinha = '';
  let emTri = {};   // id da chegada → nomes de quem está com a triagem dela aberta (sem eu)
  function assinarPresenca() {
    if (presenca) return;
    const u = App.ctx().usuario;
    presMinha = String(u.id || u.login);
    presenca = BD.cli.channel('em-triagem', { config: { presence: { key: presMinha } } });
    presenca.on('presence', { event: 'sync' }, () => {
      const st = presenca.presenceState();
      const novo = {};
      Object.keys(st).forEach(k => {
        if (k === presMinha) return;   // eu mesmo (em outra aba do navegador) não conto
        st[k].forEach(p => {
          if (!p.chegada) return;
          const l = novo[p.chegada] || (novo[p.chegada] = []);
          if (l.indexOf(p.nome) < 0) l.push(p.nome);
        });
      });
      emTri = novo;
      if (dados) desenhaLista();
      if (typeof Atendimento !== 'undefined' && Atendimento.presenca) Atendimento.presenca();
    });
    presenca.subscribe(st => {
      presOk = st === 'SUBSCRIBED';
      if (presOk) enviarPresenca();
    });
  }
  function enviarPresenca() {
    if (!presenca || !presOk) return;   // ao terminar de entrar no canal, manda o que ficou guardado
    const u = App.ctx() && App.ctx().usuario;
    presenca.track({ chegada: presQuero, nome: u ? String(u.nome || u.login).split(' ')[0] : '' }).catch(() => { });
  }
  // A triagem (atendimento.js) chama com o id da chegada ao abrir e com null ao sair.
  function emTriagem(id) {
    id = id || null;
    if (id === presQuero) return;
    presQuero = id;
    enviarPresenca();
  }
  function outrosEm(id) { return emTri[id] || []; }

  // ---------- começo ----------
  let ligado = false;
  function iniciar() {
    document.body.classList.add('ok-fila');
    try { la = localStorage.getItem('cras_fila_lista') !== '0'; } catch (e2) { }
    if (!ligado) {
      ligado = true;
      // abre/fecha a gaveta: com mouse, ao passar por cima (0,14 s) e fecha ao sair (0,3 s); toque, pelo clique.
      const painel = $('filaPainel');
      let phT = null;
      painel.addEventListener('mouseenter', () => {
        if (window.matchMedia && matchMedia('(hover: none)').matches) return;
        clearTimeout(phT); phT = setTimeout(() => document.body.classList.add('drawer'), 140);
      });
      painel.addEventListener('mouseleave', () => {
        if (window.matchMedia && matchMedia('(hover: none)').matches) return;
        clearTimeout(phT); phT = setTimeout(() => {
          const a = document.activeElement;
          if (arrastando || (a && a.closest && a.closest('aside') && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName))) return;
          document.body.classList.remove('drawer');
        }, 300);
      });
      $('bFila').addEventListener('click', () => document.body.classList.toggle('drawer'));
      // clicando fora fecha a gaveta (a menos que tenha clicado dentro dela ou no botão)
      document.addEventListener('click', ev => {
        if (!document.body.classList.contains('drawer')) return;
        if (ev.composedPath().some(n => n.tagName === 'ASIDE' || n.id === 'bFila' || n.id === 'bolha')) return;
        document.body.classList.remove('drawer');
      });
      document.addEventListener('keydown', ev => { if (ev.key === 'Escape') document.body.classList.remove('drawer'); });
      // cabeçalho da gaveta
      $('bAdd').addEventListener('click', toggleAdd);
      $('bAtu').addEventListener('click', carregar);
      // bolha
      $('cpf').addEventListener('input', ev => { ev.target.value = maskCpf(ev.target.value); armaBolha(); cpfBusca(); });
      $('cpf').addEventListener('keydown', ev => { if (ev.key === 'Enter') addNome(''); });
      $('nome').addEventListener('input', () => { armaBolha(); $('nome').dataset.auto = ''; });
      $('nome').addEventListener('keydown', ev => { if (ev.key === 'Enter') addNome(''); });
      $('ncl').addEventListener('change', armaBolha);
      $('nobs').addEventListener('input', armaBolha);
      $('bColocar').addEventListener('click', () => addNome(''));
      $('bAtender').addEventListener('click', () => addNome('ATENDER'));
      $('bOrient').addEventListener('click', () => addNome('ORIENT'));
      // classificação da bolha
      classificacoes(true).then(cs => {
        $('ncl').innerHTML = '<option value="">— triagem depois —</option>' + cs.map(c => '<option value="' + c.id + '">' + e(c.nome) + '</option>').join('');
      }).catch(() => { });
      // lista: Recolher / Ver fila + voltar à ordem automática
      $('bLista').addEventListener('click', toggleLista);
      $('bAuto').addEventListener('click', async () => {
        const r = await App.tarefa(() => BD.rpc('fila_restaurar'), 'Ordem automática.');
        if (r) { dados = r; desenhar(); }
      });
    }
    assinar();
    assinarPresenca();
    carregar();
  }
  function parar() {
    document.body.classList.remove('ok-fila', 'drawer');
    if (canal) { try { BD.cli.removeChannel(canal); } catch (e) { } canal = null; }
    // Ao sair do sistema, some da lista "em triagem" dos outros.
    if (presenca) { try { presenca.untrack(); BD.cli.removeChannel(presenca); } catch (e) { } presenca = null; presOk = false; presQuero = null; emTri = {}; }
  }

  return { iniciar, parar, carregar, classificacoes, demandas, cpfMascara, soDigitos, desenhaFaixa, excluir, selecionar, emTriagem, outrosEm };
})();
