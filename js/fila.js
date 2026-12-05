/* =====================================================================================
   fila.js — a fila do dia (gaveta à esquerda), adicionar, triagem, ordem e excluir.
   A gaveta é sempre visível depois do login: encolhida é a tira de números; ao abrir,
   mostra os cartões da fila em tempo real (assina a tabela fila_sinal e pede fila_hoje).
   Regras de negócio ficam no banco (07-fila.sql); aqui a tela só mostra e chama.
   ===================================================================================== */
const Fila = (() => {
  const e = App.esc;
  const $ = id => document.getElementById(id);

  let dados = null;         // o que fila_hoje() devolveu
  let filtro = 'todos';     // 'todos' | 'adm' | 'psico' | 'sem'
  let canal = null;         // assinatura do tempo real
  let _class = null, _dem = null; // cache das listas (classificações e demandas)

  // ---------- utilidades ----------
  function soDigitos(s) { return String(s || '').replace(/\D/g, ''); }
  function cpfMascara(s) {
    s = soDigitos(s);
    if (s.length !== 11) return s;
    return s.slice(0, 3) + '.' + s.slice(3, 6) + '.' + s.slice(6, 9) + '-' + s.slice(9);
  }
  function horaDe(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  // Espera a pessoa parar de digitar por "ms" antes de chamar fn.
  // pendente()/cancelar(): para um botão poder gravar na hora, sem esperar (triagem).
  function debounce(fn, ms) {
    let t = null;
    const f = function () { const a = arguments; clearTimeout(t); t = setTimeout(() => { t = null; fn.apply(null, a); }, ms); };
    f.pendente = () => t !== null;
    f.cancelar = () => { clearTimeout(t); t = null; };
    return f;
  }
  // Espera: amarela ≥ 60 min, vermelha ≥ 120 (como hoje). Devolve o texto e a classe.
  function esperaInfo(min) {
    if (min >= 120) return { cls: 'vm', txt: min + ' min' };
    if (min >= 60) return { cls: 'am', txt: min + ' min' };
    return { cls: '', txt: min < 1 ? 'agora' : min + ' min' };
  }

  // ---------- listas (classificações e demandas), carregadas uma vez e em cache ----------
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
      // Sessão vencida ou banco fora do ar: a fila simplesmente não atualiza; o erro
      // aparece quando a pessoa tentar clicar. Não incomoda aqui (o tempo real chama toda hora).
      App.logErro('fila:carregar', erro.message || String(erro));
    } finally {
      carregando = false;
    }
  }
  function desenhar() {
    if (!dados) return;
    const r = dados.resumo || {};
    pintaEspera();
    $('fTiraFila').querySelector('b').textContent = r.total || 0;
    $('fTiraTri').querySelector('b').textContent = r.semTriagem || 0;
    $('fTiraAdm').querySelector('b').textContent = r.adm || 0;
    $('fTiraPsi').querySelector('b').textContent = r.psico || 0;
    $('fTiraAb').querySelector('b').textContent = r.abertos || 0;
    // tira: pintada quando alguém passou do tempo
    const tira = $('filaTira');
    tira.classList.toggle('w-am', !!dados.tiraAm);
    tira.classList.toggle('w-vm', !!dados.tiraVm);
    $('ladoRest').classList.toggle('hide', !dados.manual);
    desenhaItens();
    desenhaEmAtendimento();
    desenhaMeuAb();
  }

  // A cor da gaveta/tira acompanha quem está há mais tempo esperando (amarelo/vermelho).
  function pintaEspera() {
    const itens = dados.itens || [];
    let am = false, vm = false;
    itens.forEach(i => { if (i.espera_min >= 120) vm = true; else if (i.espera_min >= 60) am = true; });
    dados.tiraAm = am; dados.tiraVm = vm;
    const painel = $('filaPainel');
    painel.classList.toggle('w-am', am && !vm);
    painel.classList.toggle('w-vm', vm);
    const b = $('bFila');
    b.classList.toggle('w-am', am && !vm); b.classList.toggle('w-vm', vm);
    b.textContent = 'Fila (' + (dados.resumo ? dados.resumo.total || 0 : 0) + ')';
  }

  // ---------- cartões ----------
  function desenhaItens() {
    const el = $('ladoItens');
    const todos = dados.itens || [];
    const lista = todos.filter(i =>
      filtro === 'todos' ? true :
      filtro === 'adm' ? i.tipo === 'ADM' :
      filtro === 'psico' ? i.tipo === 'PSICO' : !i.triado);
    document.querySelectorAll('#ladoFiltros button').forEach(b => b.classList.toggle('on', b.dataset.f === filtro));
    if (!lista.length) {
      el.innerHTML = '<p class="mut" style="margin:12px 4px">' +
        (todos.length ? 'Nada neste filtro.' : 'A fila está vazia.') + '</p>';
      return;
    }
    el.innerHTML = lista.map((i, k) => {
      const esp = esperaInfo(i.espera_min);
      const prio = i.primeiro ? 'agendamento' : (i.no_fim ? 'reunião' : (i.prioridade ? 'prioridade' : (i.tipo === 'PSICO' ? 'psicossocial' : 'atendimento')));
      const tags = [];
      if (i.prioridade) tags.push('<span class="tg am">prioridade</span>');
      if (i.primeiro) tags.push('<span class="tg az">agendado</span>');
      if (i.no_fim) tags.push('<span class="tg ro">reunião</span>');
      if (i.triado) tags.push('<span class="tg vd">triada</span>');
      if (!i.cpf) tags.push('<span class="tg vm">sem CPF</span>');
      return '<div class="cd' + (i.cpf ? '' : ' sem') + '" draggable="true" data-id="' + e(i.id) + '" data-k="' + k + '">' +
        '<div class="prio" style="background:' + (i.cor || (i.prioridade ? '#fff3cd' : (i.tipo === 'PSICO' ? '#f1e8fa' : '#eef4fd'))) + '">' +
        '<span class="pp">' + e(prio) + '</span>' +
        '<span class="pe ' + esp.cls + '">' + e(esp.txt) + '</span></div>' +
        '<div class="cdNome">' + e(i.nome) + '</div>' +
        '<div class="cdSub">' + (i.cpf ? e(cpfMascara(i.cpf)) : '') + (i.cpf ? '' : ' · CPF não informado') +
        ' · chegou ' + e(horaDe(i.entrada)) + '</div>' +
        (i.classificacao ? '<div>' + tags.join('') + '<span class="tg">' + e(i.classificacao) + '</span></div>' : '<div>' + tags.join('') + '</div>') +
        '<div class="cdAcoes"><button type="button" class="cheio" data-atender="' + e(i.id) + '">Atender</button>' +
        '<button type="button" class="sec" data-triar="' + e(i.id) + '">Triagem</button>' +
        '<button type="button" class="sec" data-excluir="' + e(i.id) + '" title="Excluir da fila">✕</button></div></div>';
    }).join('');
    el.querySelectorAll('[data-atender]').forEach(b => b.onclick = () => atender(b.dataset.atender));
    el.querySelectorAll('[data-triar]').forEach(b => b.onclick = () => App.ir('triage', { chegadaId: b.dataset.triar }));
    el.querySelectorAll('[data-excluir]').forEach(b => b.onclick = () => excluir(b.dataset.excluir));
    ligaArrastar(el);
  }

  // ---------- "em atendimento" (os abertos, com Assumir) ----------
  function desenhaEmAtendimento() {
    const lista = dados.emAtendimento || [];
    $('abTit').textContent = 'Em atendimento (' + lista.length + ')';
    $('abLista').innerHTML = lista.length ? lista.map(a =>
      '<div class="emat"><div class="txt"><b>' + e(a.nome) + '</b>' +
      '<small>' + e(a.tipo === 'PSICO' ? 'psicossocial' : 'administrativo') + ' · ' + e(a.servidor || '—') + ' · nº ' + e(a.numero) + '</small></div>' +
      (a.minha ? '<span class="tg vd">meu</span>'
        : '<button type="button" class="sec sm" data-assumir="' + e(a.id) + '">Assumir</button>') + '</div>').join('')
      : '<p class="mut" style="margin:8px 4px">Ninguém em atendimento.</p>';
    $('abLista').querySelectorAll('[data-assumir]').forEach(b => b.onclick = () => assumir(b.dataset.assumir));
  }

  // Faixa "você tem um atendimento aberto" no topo da gaveta.
  function desenhaMeuAb() {
    const meu = (dados.emAtendimento || []).filter(a => a.minha);
    const el = $('ladoMeuAb');
    if (!el) return;
    el.classList.toggle('hide', !meu.length);
    if (meu.length) el.querySelector('b').textContent = 'Você está atendendo ' + meu.map(a => a.nome).join(', ');
    desenhaFaixa(meu);
  }

  // Faixa amarela no alto da tela (#meuAb), igual à de hoje: avisa que você tem um atendimento aberto,
  // há quanto tempo, e tem o botão "Abrir" para voltar a ele. Na própria ficha, diz só "Em atendimento".
  function tempoDe(min) { return min < 60 ? min + ' min' : Math.floor(min / 60) + 'h' + String(min % 60).padStart(2, '0'); }
  function desenhaFaixa(meu) {
    const f = $('meuAb');
    if (!f) return;
    if (!meu) meu = ((dados && dados.emAtendimento) || []).filter(a => a.minha);
    f.classList.toggle('hide', !meu.length);
    if (!meu.length) { f.innerHTML = ''; return; }
    const m = meu[0];
    const min = Math.max(0, Math.round((Date.now() - new Date(m.desde).getTime()) / 60000));
    const aqui = App.atual() === 'atendimento' && typeof Atendimento !== 'undefined' && Atendimento.ativoId() === m.id;
    f.innerHTML = '<span style="flex:1">' + (aqui ? 'Em atendimento' : 'Você tem um atendimento aberto com') + ' <b>' + e(m.nome) + '</b> · há ' + e(tempoDe(min)) +
      (meu.length > 1 ? ' · e mais ' + (meu.length - 1) : '') + '</span>' +
      (aqui ? '' : '<button type="button" class="sm" data-meuab="' + e(m.id) + '">Abrir</button>');
    const b = f.querySelector('[data-meuab]');
    if (b) b.onclick = () => App.ir('atendimento', { atdId: b.dataset.meuab });
  }
  // O "há X min" anda sozinho, mesmo sem a fila mudar.
  setInterval(() => { if (dados) desenhaFaixa(); }, 60000);

  // ---------- ações ----------
  async function atender(id) {
    const r = await App.tarefa(() => BD.rpc('atd_puxar', { p_chegada: id }), 'Atendimento aberto.');
    if (r) { await carregar(); App.ir('atendimento'); }
  }
  async function assumir(id) {
    const r = await App.tarefa(() => BD.rpc('atd_assumir', { p_atd: id }), 'Atendimento assumido.');
    if (r) { await carregar(); App.ir('atendimento'); }
  }
  async function excluir(id) {
    const item = (dados.itens || []).find(i => i.id === id);
    if (!item) return;
    const motivo = await new Promise(ok => {
      const j = App.janela('<h2>Excluir ' + e(item.nome) + ' da fila</h2>' +
        '<label for="xMotivo">Motivo (opcional)</label><input id="xMotivo" placeholder="desistiu, duplicada, engano…">' +
        '<div class="row fim"><button type="button" class="sec" data-n>Cancelar</button><button type="button" class="dang" data-s>Excluir</button></div>');
      j.el.querySelector('[data-n]').onclick = () => { j.fechar(); ok(null); };
      j.el.querySelector('[data-s]').onclick = () => { const m = j.el.querySelector('#xMotivo').value.trim(); j.fechar(); ok(m); };
    });
    if (motivo === null) return;
    const r = await App.tarefa(() => BD.rpc('fila_excluir', { p_chegada: id, p_motivo: motivo }));
    if (r) carregar();
  }

  // ---------- ordem manual (arrastar e soltar) ----------
  // Só se arrasta no filtro "Todos": com filtro, a lista na tela é parcial e a ordem mandada ao banco sairia errada.
  let arrastando = null;
  function ligaArrastar(el) {
    if (filtro !== 'todos') {
      el.querySelectorAll('.cd[draggable]').forEach(cd => cd.setAttribute('draggable', 'false'));
      return;
    }
    // O "soltar" da lista é ligado UMA vez só: a lista é redesenhada a cada mudança da fila (tempo real),
    // e ligar de novo a cada desenho fazia um arraste mandar dezenas de pedidos iguais ao banco.
    if (!el.dataset.arrastarLigado) {
      el.dataset.arrastarLigado = '1';
      el.addEventListener('dragend', async () => {
        if (filtro !== 'todos') return;
        const ids = Array.from(el.querySelectorAll('.cd')).map(c => c.dataset.id);
        const original = (dados.itens || []).map(i => i.id);
        if (ids.join() === original.join()) return;
        const r = await App.tarefa(() => BD.rpc('fila_ordem', { p_ids: ids }));
        if (r) { dados = r; desenhar(); } else desenhar();
      });
    }
    el.querySelectorAll('.cd[draggable]').forEach(cd => {
      cd.addEventListener('dragstart', ev => { arrastando = cd; cd.classList.add('arrastando'); ev.dataTransfer.effectAllowed = 'move'; });
      cd.addEventListener('dragend', () => { cd.classList.remove('arrastando'); arrastando = null; });
      cd.addEventListener('dragover', ev => {
        ev.preventDefault();
        const alvo = ev.target.closest('.cd');
        if (arrastando && alvo && alvo !== arrastando) {
          const box = alvo.getBoundingClientRect();
          const meio = box.top + box.height / 2;
          el.insertBefore(arrastando, ev.clientY < meio ? alvo : alvo.nextSibling);
        }
      });
      cd.addEventListener('drop', ev => { ev.preventDefault(); });
    });
  }

  // ---------- adicionar à fila (janela) ----------
  function addJanela() {
    const j = App.janela('<h2>Adicionar à fila</h2>' +
      '<label for="aNome">Nome</label><input id="aNome" autocomplete="off">' +
      '<label for="aCpf">CPF (opcional)</label><input id="aCpf" autocomplete="off" inputmode="numeric" maxlength="14"><div class="dica" id="aCpfDica"></div>' +
      '<label for="aClass">Classificação (opcional)</label><select id="aClass"></select>' +
      '<details class="obsBox"><summary>Observação (opcional)</summary><textarea id="aObs" rows="2"></textarea></details>' +
      '<div class="row fim" style="margin-top:12px"><button type="button" class="sec" data-n>Cancelar</button>' +
      '<button type="button" class="sec" id="aOrient">Orientação</button>' +
      '<button type="button" id="aAdd">Adicionar</button>' +
      '<button type="button" class="ok" id="aAtender">Atender agora</button></div>');
    const q = s => j.el.querySelector(s);
    q('[data-n]').onclick = j.fechar;
    // lista de classificações que ficam na fila
    classificacoes(true).then(cs => {
      q('#aClass').innerHTML = '<option value="">— mesma de quem atende —</option>' +
        cs.map(c => '<option value="' + c.id + '">' + e(c.nome) + '</option>').join('');
    }).catch(() => { });
    // CPF: mascara e mostra o nome de quem já passou pelo sistema novo
    q('#aCpf').oninput = ev => {
      const v = soDigitos(ev.target.value);
      ev.target.value = v.length > 11 ? cpfMascara(v.slice(0, 11)) : cpfMascara(v);
      const dica = q('#aCpfDica');
      dica.textContent = '';
      if (soDigitos(ev.target.value).length === 11) {
        BD.rpc('pessoa_por_cpf', { p_cpf: soDigitos(ev.target.value) }).then(p => {
          if (p && p.nome) dica.textContent = 'Já atendemos: ' + p.nome;
        }).catch(() => { });
      }
    };
    const ler = () => ({
      nome: q('#aNome').value.trim(),
      cpf: soDigitos(q('#aCpf').value),
      classificacao: q('#aClass').value ? Number(q('#aClass').value) : null,
      obs: q('#aObs').value.trim()
    });
    const mandar = async (acao) => {
      const d = ler();
      if (!d.nome) return App.aviso('Digite o nome.', 'err');
      if (d.cpf && d.cpf.length !== 11) return App.aviso('O CPF precisa ter 11 números. Deixe em branco se não souber.', 'err');
      q('[data-n]').disabled = q('#aAdd').disabled = q('#aOrient').disabled = q('#aAtender').disabled = true;
      try {
        let r = await BD.rpc('fila_adicionar', { p_nome: d.nome, p_cpf: d.cpf || null, p_classificacao: d.classificacao, p_obs: d.obs || null, p_acao: acao });
        if (r && r.duplicado) {
          const sim = await App.confirmar('Já existe uma pessoa com este nome aguardando. Adicionar mesmo assim?', 'Adicionar', true);
          if (!sim) { j.fechar(); return; }
          r = await BD.rpc('fila_adicionar', { p_nome: d.nome, p_cpf: d.cpf || null, p_classificacao: d.classificacao, p_obs: d.obs || null, p_acao: acao, p_confirmar: true });
        }
        App.aviso(r && r.mensagem ? r.mensagem : 'Pronto.', 'ok');
        j.fechar();
        await carregar();
        if (acao === 'ATENDER') App.ir('atendimento');
      } catch (erro) {
        App.aviso(erro.message, 'err');
      } finally {
        q('[data-n]').disabled = q('#aAdd').disabled = q('#aOrient').disabled = q('#aAtender').disabled = false;
      }
    };
    q('#aAdd').onclick = () => mandar('');
    q('#aOrient').onclick = () => mandar('ORIENT');
    q('#aAtender').onclick = () => mandar('ATENDER');
  }

  // ---------- triagem (ficha que salva sozinha) ----------
  const Triagem = (() => {
    let el = null, chegada = null;
    const salvarAuto = debounce(auto, 700);

    async function abrir(elemento, ctx, d) {
      el = elemento;
      const id = (d && d.chegadaId) || (d && d.chegada && d.chegada.id);
      if (!id) return App.ir('atendimento');
      // acha a chegada na fila carregada (ou já veio no contexto)
      chegada = (d && d.chegada) || ((dados && dados.itens || []).find(i => i.id === id));
      if (!chegada) { await carregar(); chegada = (dados.itens || []).find(i => i.id === id); }
      if (!chegada) { el.innerHTML = '<p class="mut">Esta pessoa não está mais na fila.</p>'; return; }
      const cs = await classificacoes(true).catch(() => []);
      el.innerHTML = '<div class="ficha"><div class="cab"><h2>Triagem</h2>' +
        '<button type="button" class="sec sm" data-voltar>‹ Voltar</button></div>' +
        '<div class="card"><label for="tNome">Nome</label><input id="tNome" value="' + e(chegada.nome) + '">' +
        '<label for="tCpf">CPF</label><input id="tCpf" inputmode="numeric" maxlength="14" value="' + e(chegada.cpf ? cpfMascara(chegada.cpf) : '') + '"><div class="dica" id="tCpfDica"></div>' +
        '<label for="tClass">Classificação</label><select id="tClass">' +
        '<option value="">— escolha —</option>' +
        cs.map(c => '<option value="' + c.id + '"' + (chegada.classificacao_id === c.id ? ' selected' : '') + '>' + e(c.nome) + '</option>').join('') +
        '</select>' +
        '<label for="tObs">Observação</label><textarea id="tObs" rows="3">' + e(chegada.obs || '') + '</textarea>' +
        '<div class="row fim"><button type="button" class="ok" id="tAtender">Atender</button>' +
        '<button type="button" class="sec" id="tOrient">Concluir como orientação</button>' +
        '<button type="button" id="tSalvar">Salvar triagem</button></div></div></div>';
      el.querySelector('[data-voltar]').onclick = () => App.ir('atendimento');
      el.querySelector('#tNome').oninput = salvarAuto;
      el.querySelector('#tCpf').oninput = () => { mascaraCpf('tCpf'); salvarAuto(); };
      el.querySelector('#tObs').oninput = salvarAuto;
      el.querySelector('#tAtender').onclick = async () => {
        await esperaAuto();
        const r = await App.tarefa(() => BD.rpc('atd_puxar', { p_chegada: chegada.id }), 'Atendimento aberto.');
        if (r) { await carregar(); App.ir('atendimento'); }
      };
      el.querySelector('#tOrient').onclick = async () => {
        const ok = await App.confirmar('Registrar como orientação e tirar da fila?', 'Orientação');
        if (!ok) return;
        await esperaAuto();
        const r = await App.tarefa(() => BD.rpc('fila_orientacao', { p_chegada: chegada.id, p_texto: el.querySelector('#tObs').value.trim() }));
        if (r) { App.aviso(r.mensagem || 'Orientação registrada.', 'ok'); await carregar(); App.ir('atendimento'); }
      };
      el.querySelector('#tSalvar').onclick = async () => {
        await esperaAuto();
        const r = await App.tarefa(() => BD.rpc('fila_triar', { p_chegada: chegada.id, p_dados: ler() }));
        if (r) { App.aviso(r.mensagem || 'Triagem salva.', 'ok'); await carregar(); App.ir('atendimento'); }
      };
    }

    // Atenção: aqui "$" é getElementById, então o id vai SEM o "#" (com "#" volta null e a triagem quebrava).
    function mascaraCpf(id) {
      const i = $(id), v = soDigitos(i.value);
      i.value = cpfMascara(v);
      const dica = $('tCpfDica');
      dica.textContent = '';
      if (v.length === 11) {
        BD.rpc('pessoa_por_cpf', { p_cpf: v }).then(p => {
          if (p && p.nome && p.nome !== $('tNome').value) dica.textContent = 'Já atendemos: ' + p.nome;
        }).catch(() => { });
      }
    }

    function ler() {
      return {
        nome: $('tNome').value.trim(),
        cpf: soDigitos($('tCpf').value),
        classificacao: $('tClass').value ? Number($('tClass').value) : null,
        obs: $('tObs').value.trim()
      };
    }
    // Salvamento automático: só os dados (não marca a triagem nem cria a pessoa).
    // "emCurso" guarda o salvamento que está indo, para o Atender/Orientação/Salvar esperarem por ele.
    let emCurso = null;
    async function auto() {
      if (!el || !chegada || !$('tNome')) return;
      const d = ler();
      if (!d.nome || d.nome.length < 2) return;
      emCurso = BD.rpc('fila_triar', { p_chegada: chegada.id, p_dados: { so_dados: true, nome: d.nome, cpf: d.cpf, obs: d.obs } })
        .then(() => carregar())
        .catch(() => { /* salvar sozinho não incomoda com erro */ });
      await emCurso;
      emCurso = null;
    }
    // Antes de um botão: corta a espera de 700 ms e grava já o que foi digitado por último.
    async function esperaAuto() {
      if (salvarAuto.pendente()) { salvarAuto.cancelar(); await auto(); }
      else if (emCurso) await emCurso;
    }

    return { abrir };
  })();

  // ---------- tempo real ----------
  function assinar() {
    if (canal) return;
    canal = BD.cli.channel('fila')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fila_sinal' }, () => {
        if (document.body.classList.contains('ok-fila') || $('ladoItens')) carregar();
      })
      .subscribe();
  }

  // ---------- começo (chamado pelo login depois de entrar) ----------
  let ligado = false;
  function iniciar() {
    document.body.classList.add('ok-fila');
    if (!ligado) {
      ligado = true;
      // abre/fecha a gaveta
      $('filaPainel').addEventListener('mouseenter', () => document.body.classList.add('drawer'));
      $('filaPainel').addEventListener('mouseleave', () => document.body.classList.remove('drawer'));
      $('filaPainel').addEventListener('click', () => document.body.classList.add('drawer'));
      $('bFila').addEventListener('click', () => document.body.classList.toggle('drawer'));
      document.addEventListener('keydown', ev => { if (ev.key === 'Escape') document.body.classList.remove('drawer'); });
      // tira: filtros + abrir
      [['fTiraFila', 'todos'], ['fTiraTri', 'sem'], ['fTiraAdm', 'adm'], ['fTiraPsi', 'psico']].forEach(([id, f]) => {
        $(id).addEventListener('click', () => { filtro = f; document.body.classList.add('drawer'); desenhaItens(); });
      });
      $('fTiraAb').addEventListener('click', () => { document.body.classList.add('drawer'); });
      document.querySelectorAll('#ladoFiltros button').forEach(b => b.addEventListener('click', () => { filtro = b.dataset.f; desenhaItens(); }));
      $('ladoAdd').addEventListener('click', addJanela);
      $('ladoMeuAb').addEventListener('click', () => App.ir('atendimento'));
      $('ladoRest').addEventListener('click', async () => {
        const r = await App.tarefa(() => BD.rpc('fila_restaurar'), 'Ordem automática.');
        if (r) { dados = r; desenhar(); }
      });
    }
    assinar();
    carregar();
  }
  function parar() {
    document.body.classList.remove('ok-fila', 'drawer');
    if (canal) { try { BD.cli.removeChannel(canal); } catch (e) { } canal = null; }
  }

  // A triagem é uma "tela" que não aparece na barra (menu:false): só se entra clicando num cartão.
  App.registrar({ id: 'triage', titulo: 'Triagem', menu: false, pode: () => true, abrir: Triagem.abrir });

  return { iniciar, parar, carregar, classificacoes, demandas, cpfMascara, soDigitos, desenhaFaixa: () => desenhaFaixa() };
})();
