/* =====================================================================================
   atendimento.js — a aba "Atendimento": a ficha de quem estou atendendo, igual à de hoje.
   Estrutura e classes copiadas do sistema atual (aparencia/ORIGINAL-fila-triagem-atendimento.md):
     • card 1: nome/CPF (✏️ edita na própria linha) + descrição (recolhível);
     • card 2: os 4 slots de demanda (a demanda seguinte só aparece depois de escolher a anterior);
     • card 3: barra fixa com Encaminhar para + Finalizar/Encaminhar · Desistir · Orientação.
   Cada chamada antiga virou BD.rpc (veja a tabela "de → para" do guia). A pessoa é achada pelo id.
   Deixado de fora (partes futuras): reunião, ICOM, Dia.
   Os alertas e o histórico da pessoa (alertas.js) entram abaixo do cartão principal, na
   triagem e no atendimento.
   ===================================================================================== */
const Atendimento = (() => {
  const e = App.esc;
  const $ = id => document.getElementById(id);   // atenção: id SEM "#"

  let el = null;
  let meus = [];        // meus_atendimentos().itens
  let ativo = null;     // o atendimento aberto agora
  let demandas = [];    // tabela demandas (todas as ativas)
  let classes = [];     // classificações "que ficam na fila" (para encaminhar)
  let estado = null;    // rascunho em memória: { dem:[4 ids], ex:[4 dados], desc, enc }
  let certs = {};       // resultado da busca de certidões (id → certidão)
  let gerados = {};     // formulário já gerado em cada slot: { [i]: { id, nomeArq } }
  let selecionada = null; // a chegada em triagem (rSel), quando não há atendimento aberto
  // O que a aba está mostrando agora: 'ini' (Início), 'sel' (triagem) ou 'atd' (ficha do atendimento).
  // A faixa amarela usa: com a triagem na tela, o atendimento aberto NÃO está à vista, e ela tem que mostrar "Abrir".
  let modo = '';

  // ---------- rascunho (12 h) ----------
  const RASC = 12 * 3600000;
  function rascChave(id) { return 'cras_rasc_atd_' + id; }
  function rascLer(id) {
    try {
      const o = JSON.parse(localStorage.getItem(rascChave(id)) || 'null');
      if (!o || Date.now() - (o.t || 0) > RASC) { localStorage.removeItem(rascChave(id)); return null; }
      return o;
    } catch (e2) { return null; }
  }
  function rascGravar() {
    if (!ativo || !estado) return;
    try { localStorage.setItem(rascChave(ativo.id), JSON.stringify({ t: Date.now(), dem: estado.dem, ex: estado.ex, desc: estado.desc, enc: estado.enc })); } catch (e2) { }
  }
  function rascApagar(id) { try { localStorage.removeItem(rascChave(id)); } catch (e2) { } }
  function carregarEstado(a) {
    const o = rascLer(a.id);
    estado = o ? {
      dem: (o.dem || [null, null, null, null]).slice(0, 4),
      ex: o.ex || [{}, {}, {}, {}],
      desc: o.desc || '',
      enc: o.enc || ''
    } : { dem: [null, null, null, null], ex: [{}, {}, {}, {}], desc: '', enc: '' };
    // garante 4 posições
    while (estado.dem.length < 4) estado.dem.push(null);
    while (estado.ex.length < 4) estado.ex.push({});
  }

  // ---------- utilidades ----------
  function soDigitos(s) { return String(s || '').replace(/\D/g, ''); }
  function maskCpf(v) { const d = soDigitos(v).slice(0, 11); return d.length > 9 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{1,2})/, '$1.$2.$3-$4') : d.length > 6 ? d.replace(/(\d{3})(\d{3})(\d{1,3})/, '$1.$2.$3') : d.length > 3 ? d.replace(/(\d{3})(\d{1,3})/, '$1.$2') : d; }
  function maskTel(v) { const d = soDigitos(v).slice(0, 11); return d.length > 10 ? d.replace(/(\d{2})(\d{5})(\d{1,4})/, '($1) $2-$3') : d.length > 6 ? d.replace(/(\d{2})(\d{4})(\d{1,4})/, '($1) $2-$3') : d.length > 2 ? d.replace(/(\d{2})(\d{1,5})/, '($1) $2') : d; }
  function maskData(v) { const d = soDigitos(v).slice(0, 8); return d.length > 4 ? d.replace(/(\d{2})(\d{2})(\d{1,4})/, '$1/$2/$3') : d.length > 2 ? d.replace(/(\d{2})(\d{1,2})/, '$1/$2') : d; }
  // para comparar nomes sem acento/maiúscula (ex.: bairro digitado × lista)
  function norm(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase(); }
  // hora de entrada (a do atendimento vem como data/hora do banco) para o Comparecimento
  function horaBR(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Sao_Paulo' });
  }
  function debounce(fn, ms) {
    let t = null;
    const f = function () { const a = arguments; clearTimeout(t); t = setTimeout(() => { t = null; fn.apply(null, a); }, ms); };
    f.pendente = () => t !== null;
    f.cancelar = () => { clearTimeout(t); t = null; };
    return f;
  }
  const gravarDepois = debounce(rascGravar, 500);

  // ---------- carregar ----------
  async function abrir(elemento, ctx, d) {
    el = elemento;
    if (d && d.selecionada) {
      // Clicou num cartão da fila: abre a triagem (rSel) daquela pessoa.
      // Se a ficha de um atendimento estava aberta, grava o rascunho na hora (o normal espera 0,5 s).
      if (modo === 'atd' && ativo) rascGravar();
      selecionada = d.selecionada;
      rSel();
      return;
    }
    const r = await App.tarefa(() => BD.rpc('meus_atendimentos'));
    meus = (r && r.itens) || [];
    if (meus.length) {
      selecionada = null;
      demandas = await Fila.demandas().catch(() => []);
      classes = await Fila.classificacoes(true).catch(() => []);
      ativo = meus.find(x => x.id === (d && d.atdId)) || meus[meus.length - 1];
      desenhar();
    } else if (selecionada) {
      rSel();
    } else {
      inicio(el, ctx);
    }
  }

  // O nome da aba acompanha o estado: "Início" sem atendimento, "Atendimento" com atendimento aberto.
  function rotuloAba(temAtd) {
    const b = document.querySelector('#nav [data-v="atendimento"]');
    if (b) b.textContent = temAtd ? 'Atendimento' : 'Início';
    // A faixa amarela muda de "Abrir" para "Em atendimento" conforme a ficha mostrada.
    if (typeof Fila !== 'undefined' && Fila.desenhaFaixa) Fila.desenhaFaixa();
  }

  // Boas-vindas (o que era a aba "Início").
  function inicio(el, ctx) {
    modo = 'ini';
    if (Fila.emTriagem) Fila.emTriagem(null);
    rotuloAba(false);
    const u = ctx.usuario;
    const hoje = String(ctx.hoje || '').split('-').reverse().join('/');
    el.innerHTML = '<div class="card"><h2>Olá, ' + e(String(u.nome || '').split(' ')[0]) + '!</h2>' +
      '<p>Hoje: ' + e(hoje) + ' · Perfil: ' + e(u.perfil) + (u.nivel !== 'NORMAL' ? ' · ' + e(u.nivel) : '') + '</p></div>' +
      '<div class="card"><h2>Como usar</h2>' +
      '<ul style="margin:0;padding-left:20px;line-height:1.8">' +
      '<li><b>Fila</b>: fica na gaveta à esquerda. Passe o mouse (ou toque) na tira para abri-la; clique no nome da pessoa para abrir a triagem aqui, com o botão <b>Atender</b>.</li>' +
      '<li><b>Adicionar</b>: o botão <b>＋</b> (no alto da gaveta) põe alguém na fila, orienta ou já atende na hora.</li>' +
      '<li><b>Atendimento</b>: esta aba mostra quem você está atendendo, com as demandas e os botões Finalizar, Encaminhar, Devolver e Orientação.</li>' +
      '</ul></div>';
  }

  // ---------- triagem (rSel): a ficha da pessoa selecionada, que salva sozinha ----------
  // Os botões (Atender, Finalizar, Orientação) esperam o salvamento automático terminar,
  // porque o banco confere o nome da pessoa: se o automático trocou o nome, o botão já usa o novo.
  const selAuto = debounce(selAutoSalvar, 2500);
  let selEmCurso = null;
  let selClass = [];   // classificações da triagem (para o aviso "outra área")

  function rSel() {
    if (!el || !selecionada) return;
    modo = 'sel';
    rotuloAba(true);
    if (Fila.emTriagem) Fila.emTriagem(selecionada.id);   // os outros veem "em triagem com …" no cartão
    const x = selecionada;
    el.innerHTML = '<div class="card"><div class="row" style="align-items:center"><h2 style="margin:0;flex:1">Triagem e atendimento</h2>' +
      '<span id="triAutoH" class="sub"></span>' +
      // disquete desenhado, na cor do tema (o emoji 💾 tinha cor própria e não seguia o padrão), como hoje
      '<button type="button" class="ghost ic" id="sSalvar" title="Salvar agora nome, CPF e observação (eles também se salvam sozinhos ao digitar). Não marca a triagem." aria-label="Salvar dados">' +
      '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h11l3 3v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M7 3v5h8V3M7 21v-7h10v7"/></svg></button></div>' +
      '<div class="g2"><div><label for="scpf">CPF</label><input id="scpf" inputmode="numeric" maxlength="14" placeholder="000.000.000-00" value="' + e(x.cpf ? maskCpf(x.cpf) : '') + '"></div>' +
      '<div><label for="snome">Nome</label><input id="snome" value="' + e(x.nome) + '"></div></div><div id="scpfH" class="sub"></div>' +
      '<label for="sst">Classificação</label><select id="sst"></select>' +
      '<label for="sobs">Observação da triagem <small style="font-weight:400">(segue para a descrição do atendimento)</small></label>' +
      '<textarea id="sobs" rows="2" maxlength="1500">' + e(x.obs || '') + '</textarea>' +
      '<div id="sOutros" class="triL"></div>' +
      '<div id="hint" class="sub"></div>' +
      '<div class="acs"><button type="button" id="bAt" class="ok">Atender</button>' +
      '<button type="button" class="sec" id="sFinalizar">Finalizar triagem</button>' +
      '<button type="button" class="amarelo" id="sOrient">Concluir como orientação</button></div>' +
      '<div class="acs"><button type="button" class="lnk" style="color:#c62828" id="sExcluir">Excluir da fila</button></div></div>' +
      '<div class="card">' + Alertas.bloco() + '</div>' + Alertas.historicoBloco();
    Fila.classificacoes(true).then(cs => {
      selClass = cs;
      const s = $('sst');
      if (!s) return;
      s.innerHTML = cs.map(c => '<option value="' + c.id + '"' + (c.id === x.classificacao_id ? ' selected' : '') + '>' + e(c.nome) + '</option>').join('');
      chkAtenderSel();
    }).catch(() => { });
    $('scpf').addEventListener('input', ev => {
      ev.target.value = maskCpf(ev.target.value);
      selCpfBusca();
      selAuto();
      // A consulta dos alertas e do histórico é por CPF: 11 números (ou vazio, para o SUAS pelo nome).
      const d = soDigitos(ev.target.value);
      if (d.length === 0 || d.length === 11) selAlertas();
    });
    $('snome').addEventListener('input', () => { $('snome').dataset.auto = ''; selAuto(); });
    // Revisão: o SUAS casa pelo NOME. Ao sair do campo com o nome mudado, consulta de novo
    // (o "change" só dispara ao sair do campo, então não vira uma consulta por letra).
    $('snome').addEventListener('change', selAlertas);
    $('sobs').addEventListener('input', selAuto);
    $('sst').addEventListener('change', chkAtenderSel);
    $('sSalvar').onclick = async () => { await selEsperaAuto(); await selSalvarDados(); };
    $('bAt').onclick = atenderSel;
    $('sFinalizar').onclick = () => selSalvar(false);
    $('sOrient').onclick = () => selSalvar(true);
    $('sExcluir').onclick = excluirSel;
    presenca();
    selAlertas();
  }

  // Aviso na própria triagem quando outra pessoa está com a mesma chegada aberta (o fila.js chama a cada mudança).
  function presenca() {
    const o = $('sOutros');
    if (!o || modo !== 'sel' || !selecionada) return;
    const n = Fila.outrosEm ? Fila.outrosEm(selecionada.id) : [];
    o.textContent = n.length ? '⚠ Esta triagem também está aberta com ' + n.join(', ') + '.' : '';
  }

  // Alertas e histórico da pessoa na triagem. Chamado ao abrir e quando o CPF chega a 11 números.
  function selAlertas() {
    if (!selecionada || typeof Alertas === 'undefined') return;
    const cpf = soDigitos($('scpf') ? $('scpf').value : '');
    const nome = ($('snome') ? $('snome').value : selecionada.nome) || '';
    Alertas.abrir(cpf, nome);
  }

  // "Esta classificação é de outra área": o banco barra o puxar; aqui só avisa na tela.
  function chkAtenderSel() {
    const s = $('sst'); if (!s || !selClass.length) return;
    const c = selClass.find(x => x.id === Number(s.value));
    if (!c) return;
    const u = App.ctx().usuario;
    const pode = u.perfil === 'GERAL' || (u.perfil === 'OFICIAL' && c.tipo === 'ADM') || (u.perfil === 'PSICOSSOCIAL' && c.tipo === 'PSICO');
    $('bAt').disabled = !pode;
    $('hint').textContent = pode ? 'Ao tocar em Atender, a pessoa passa para ATENDIDO na planilha e você segue com as demandas.' : 'Esta classificação é de outra área: você pode salvar a triagem, mas o atendimento é de outro perfil.';
  }

  function selLer() {
    return {
      nome: $('snome').value.trim(),
      cpf: soDigitos($('scpf').value),
      classificacao: $('sst').value ? Number($('sst').value) : null,
      obs: $('sobs').value.trim()
    };
  }

  async function selCpfBusca() {
    const c = $('scpf'), nEl = $('snome'), h = $('scpfH');
    const d = soDigitos(c.value);
    if (h) h.textContent = '';
    if (d.length !== 11 || d === c.dataset.ult) return;
    c.dataset.ult = d;
    // Se o nome foi preenchido pela busca do CPF anterior, ele não vale para este CPF.
    if (nEl.dataset.auto) { nEl.value = ''; nEl.dataset.auto = ''; }
    const v = nEl.value.trim();
    if (v && !/^SEM NOME/i.test(v) && !nEl.dataset.auto && /\s/.test(v)) return;
    if (h) h.textContent = 'Procurando o nome…';
    const p = await BD.rpc('pessoa_por_cpf', { p_cpf: d }).catch(() => null);
    if (soDigitos(c.value) !== d) return;
    if (p && p.nome) {
      nEl.value = p.nome;
      nEl.dataset.auto = '1';
      if (h) h.textContent = '✔ Nome encontrado na base.';
    }
    else if (h) h.textContent = 'CPF não encontrado na base: digite o nome.';
    // O nome pode ter mudado (encontrado, limpo ou digitado): a Unipessoal não depende do
    // nome, mas o SUAS casa por ele. A consulta de alertas confere se o nome é o mesmo.
    if (typeof Alertas !== 'undefined' && selecionada) selAlertas();
  }

  async function selAutoSalvar() {
    if (!selecionada || !$('snome')) return;
    const d = selLer();
    if (!d.nome || (d.cpf && d.cpf.length !== 11)) return;
    const h = $('triAutoH'); if (h) h.textContent = 'salvando…';
    const p = BD.rpc('fila_triar', { p_chegada: selecionada.id, p_dados: { so_dados: true, nome: d.nome, cpf: d.cpf, obs: d.obs } });
    selEmCurso = p;
    try {
      const r = await p;
      if (r && r.chegada) { selecionada.nome = r.chegada.nome; selecionada.cpf = r.chegada.cpf; }
      if (Fila.carregar) Fila.carregar();
      const h2 = $('triAutoH'); if (h2) h2.textContent = '✔ salvo sozinho';
    } catch (erro) {
      const h2 = $('triAutoH'); if (h2) h2.textContent = 'não salvou sozinho: ' + (erro.message || '');
      if (/já foi atendida|em atendimento/i.test(erro.message || '')) {
        App.aviso((erro.message || '') + ' Atualize a tela.', 'err');
        selecionada = null; inicio(el, App.ctx());
      }
    } finally {
      if (selEmCurso === p) selEmCurso = null;
    }
  }

  async function selEsperaAuto() {
    if (selAuto.pendente()) { selAuto.cancelar(); await selAutoSalvar(); }
    else if (selEmCurso) await selEmCurso;
  }

  async function selSalvarDados() {
    const r = await App.tarefa(() => BD.rpc('fila_triar', { p_chegada: selecionada.id, p_dados: { so_dados: true, nome: selLer().nome, cpf: selLer().cpf, obs: selLer().obs } }));
    if (r && r.chegada) { selecionada.nome = r.chegada.nome; selecionada.cpf = r.chegada.cpf; }
    if (Fila.carregar) Fila.carregar();
  }

  async function atenderSel() {
    await selEsperaAuto();
    // Salva a triagem (classificação inclusive) antes de puxar.
    const salvo = await App.tarefa(() => BD.rpc('fila_triar', { p_chegada: selecionada.id, p_dados: selLer() }));
    if (!salvo) return;
    const r = await App.tarefa(() => BD.rpc('atd_puxar', { p_chegada: selecionada.id }), 'Atendimento aberto.');
    if (r) { selecionada = null; if (Fila.carregar) Fila.carregar(); App.ir('atendimento'); }
  }

  async function selSalvar(orientar) {
    await selEsperaAuto();
    const x = selecionada;
    if (orientar) {
      if (!(await App.confirmar('Concluir ' + (x.nome || 'esta pessoa') + ' como ORIENTAÇÃO?\nEla sai da fila como ATENDIDO TRIAGEM / ORIENTAÇÃO e entra no REGISTRO como ORIENTAÇÕES TRIAGEM (atendimento administrativo seu). A observação vai junto.', 'Concluir como orientação'))) return;
      const r = await App.tarefa(() => BD.rpc('fila_orientacao', { p_chegada: x.id, p_texto: $('sobs').value.trim() }));
      if (r) { if (typeof Alertas !== 'undefined') Alertas.limparHistorico(x.cpf); App.aviso(r.mensagem || 'Orientação registrada.', 'ok'); selecionada = null; if (Fila.carregar) Fila.carregar(); App.ir('atendimento'); }
    } else {
      const r = await App.tarefa(() => BD.rpc('fila_triar', { p_chegada: x.id, p_dados: selLer() }), 'Triagem salva.');
      if (r) { selecionada = null; if (Fila.carregar) Fila.carregar(); App.ir('atendimento'); }
    }
  }

  async function excluirSel() {
    const x = selecionada;
    if (typeof Fila !== 'undefined' && Fila.excluir) {
      const ok = await Fila.excluir(x.id);
      if (!ok) return;
    }
    selecionada = null;
    App.ir('atendimento');
  }

  function desenhar() {
    if (!el || !meus.length) return;
    modo = 'atd';
    gerados = {}; // trocou de pessoa/redesenhou: o "✔ gerado" do slot é só da janela aberta
    if (Fila.emTriagem) Fila.emTriagem(null);
    rotuloAba(true);
    const tabs = meus.map(a =>
      '<button type="button" data-tab="' + e(a.id) + '"' + (a.id === ativo.id ? ' class="on"' : '') + '>' + e(a.nome) + '</button>').join('');
    el.innerHTML = '<div class="ficha">' +
      (meus.length > 1 ? '<div class="subnav" style="margin:0 0 12px">' + tabs + '</div>' : '') +
      '<div id="atdFicha"></div></div>';
    // Antes de trocar de pessoa, grava o rascunho na hora: o salvamento normal espera 0,5 s,
    // e quem trocasse de aba logo depois de digitar perdia o finalzinho.
    el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
      // Com o formulário aberto, trocar de pessoa esconderia o que está sendo digitado.
      if (typeof Form !== 'undefined' && Form.aberto()) return App.aviso('Termine o formulário primeiro (ou feche a janela).', 'err');
      rascGravar(); ativo = meus.find(x => x.id === b.dataset.tab); desenhar();
    });
    desenhaFicha();
  }

  // Quais demandas aparecem para escolher (regra do guia): todas, menos as "só técnico"
  // quando o atendimento não é psicossocial. O "tipo" NÃO filtra: o técnico também escolhe
  // certidão/Unipessoal, e o administrativo escolhe VISITA DOMICILIAR.
  function podeVer(d, a) { return d.ativa && !d.automatica && (!d.so_tecnico || a.tipo === 'PSICO'); }
  function demandaPorId(id) { return demandas.find(x => x.id === id); }

  // A demanda seguinte só aparece depois de escolher a anterior (ou se já tiver valor).
  function slotVis(i) { return i === 0 || !!(estado.dem[i - 1] || estado.dem[i]); }

  // ---------- ficha ----------
  function desenhaFicha() {
    const a = ativo;
    carregarEstado(a);
    const alvo = $('atdFicha');

    alvo.innerHTML =
      '<div class="card">' +
      '<div class="row idL"><div style="flex:1;min-width:0"><b class="atN">' + e(a.nome) + '</b>' +
      '<div class="sub">' + (a.cpf ? e(maskCpf(a.cpf)) : 'sem CPF') + ' · ' + e(a.tipo === 'PSICO' ? 'Psicossocial' : 'Administrativo') +
      (a.ordem ? ' · etapa ' + e(a.ordem) : '') + '</div></div>' +
      '<button type="button" class="ghost sm" id="idEdBt" title="Editar nome e CPF" aria-label="Editar nome e CPF"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button></div>' +
      '<div class="row hide" id="idEd" style="margin-top:8px;flex-wrap:wrap">' +
      '<input id="anome" value="' + e(a.nome) + '" style="flex:2 1 220px;margin:0" aria-label="Nome">' +
      '<input id="acpf" inputmode="numeric" maxlength="14" placeholder="000.000.000-00" value="' + e(a.cpf || '') + '" style="flex:1 1 150px;margin:0" aria-label="CPF">' +
      '<button type="button" class="ok sm" style="flex:0 0 auto" id="idSalvar" title="Salvar nome e CPF">💾 Salvar</button></div>' +
      // Observação da triagem (só leitura): o que a recepção escreveu. No puxar, o banco guarda ela em "descricao";
      // ao finalizar, ela entra no começo da coluna L sozinha (uma vez só), então não precisa copiar para cá.
      (a.descricao ? '<div class="sub" style="margin-top:8px;white-space:pre-wrap"><b>Observação da triagem:</b> ' + e(a.descricao) + '</div>' : '') +
      '<div class="linhaD"><details class="alD" id="descD"><summary><b>Descrição</b> <span id="descSum" class="sub">' + descSum() + '</span></summary>' +
      '<textarea id="desc" rows="3" maxlength="1500" placeholder="Vai para a coluna L do registro ao finalizar ou encaminhar">' + e(estado.desc || '') + '</textarea></details></div></div>' +
      '<div class="card">' + Alertas.bloco() + '</div>' + Alertas.historicoBloco() +

      '<div class="card"><div class="row" style="align-items:center"><h3 style="margin:0 0 6px;flex:1">Demandas</h3></div>' +
      [0, 1, 2, 3].map(i => '<div class="slot' + (slotVis(i) ? '' : ' hide') + '" id="slot' + i + '">' + slotHtml(i) + '</div>').join('') + '</div>' +

      '<div class="card finBar">' +
      '<div class="row encL"><label for="est">Encaminhar para</label><select id="est">' +
      '<option value="">Não encaminhar</option>' + classes.map(c => '<option value="' + c.id + '"' + (Number(estado.enc) === c.id ? ' selected' : '') + '>' + e(c.nome) + '</option>').join('') +
      '</select></div>' +
      '<div class="acs"><button id="bFin" class="ok">' + (estado.enc ? 'Encaminhar' : 'Finalizar') + '</button>' +
      '<button type="button" class="vermelho" id="bLib" title="Devolve a pessoa à fila sem finalizar">Desistir</button>' +
      '<button type="button" class="amarelo" id="bOri" title="Era só orientação: fecha como ORIENTAÇÕES TRIAGEM">Orientação</button></div></div>';

    // --- ligações (por id, uma vez por desenho) ---
    $('idEdBt').onclick = () => $('idEd').classList.toggle('hide');
    $('acpf').addEventListener('input', ev => { ev.target.value = maskCpf(ev.target.value); });
    $('idSalvar').onclick = () => salvarId();
    $('desc').addEventListener('input', () => { estado.desc = $('desc').value; $('descSum').textContent = descSum(); gravarDepois(); });
    $('est').addEventListener('change', () => { estado.enc = $('est').value; $('bFin').textContent = $('est').value ? 'Encaminhar' : 'Finalizar'; gravarDepois(); });
    $('bFin').onclick = () => finalizar();
    $('bLib').onclick = () => liberar();
    $('bOri').onclick = () => orientar();

    // --- slots: um ouvinte só, delegado no cartão (os slots são redesenhados sozinhos) ---
    alvo.addEventListener('change', ev => {
      const sel = ev.target.closest('select[data-i]');
      if (sel && !sel.dataset.k) { setDem(Number(sel.dataset.i), sel.value); return; }
      if (ev.target.dataset && ev.target.dataset.k !== undefined) campoMudou(ev.target);
    });
    alvo.addEventListener('input', ev => {
      if (ev.target.dataset && ev.target.dataset.k !== undefined) campoMudou(ev.target);
    });
    alvo.addEventListener('click', ev => {
      const bBusca = ev.target.closest('[data-cebusca]');
      if (bBusca) { certExBusca(Number(bBusca.dataset.cebusca)); return; }
      const bOk = ev.target.closest('[data-ceok]');
      if (bOk) { certExOk(Number(bOk.dataset.ceok), Number(bOk.dataset.i)); return; }
      const bAba = ev.target.closest('[data-uniaba]');
      if (bAba) { uniAba(Number(bAba.dataset.uniaba), bAba.dataset.aba); return; }
      const bCons = ev.target.closest('[data-consulta]');
      if (bCons) { abreForm(Number(bCons.dataset.consulta), 'CONSULTA'); return; }
      const bUni = ev.target.closest('[data-uni]');
      if (bUni) { abreForm(Number(bUni.dataset.uni), 'UNICONS'); return; }
      const bForm = ev.target.closest('[data-form]');
      if (bForm) { abreForm(Number(bForm.dataset.form)); return; }
      const bVer = ev.target.closest('[data-vergerado]');
      if (bVer) { verGerado(Number(bVer.dataset.vergerado)); return; }
    });
    alvo.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') {
        const b = ev.target.closest('[data-ceq]');
        if (b) { ev.preventDefault(); certExBusca(Number(b.dataset.ceq)); }
      }
    });

    // Alertas e histórico da pessoa deste atendimento.
    if (typeof Alertas !== 'undefined') Alertas.abrir(soDigitos(ativo.cpf), ativo.nome);
  }

  // ---------- slots ----------
  function slotHtml(i) {
    const a = ativo;
    const id = estado.dem[i];
    const m = id ? demandaPorId(id) : null;
    const lista = demandas.filter(d => podeVer(d, a));
    let h = '<div class="row demL"><b class="dn" title="Demanda ' + (i + 1) + '">' + (i + 1) + 'º</b>' +
      '<select id="dem' + i + '" data-i="' + i + '" aria-label="Demanda ' + (i + 1) + '"><option value="">— nenhuma —</option>' +
      lista.map(d => '<option value="' + d.id + '"' + (id === d.id ? ' selected' : '') + '>' + e(d.nome) + '</option>').join('') +
      '</select>' +
      // 📄 formulários desta parte: Formulário de Consulta (demanda com formulário CONSULTA)
      // e Consulta Unipessoal (destino UNI). Os outros formulários são a 3d.
      (m && m.formulario === 'CONSULTA' ? '<button type="button" class="sec sm" data-consulta="' + i + '" title="Abre o Formulário de Consulta">📄 Formulário de Consulta</button>' : '') +
      (m && m.destino === 'UNI' ? '<button type="button" class="sec sm" data-uni="' + i + '" title="Opcional: abre a Consulta Unipessoal">📄 Consulta Unipessoal</button>' : '') +
      // os outros formulários (3d): o título vem do próprio motor
      (m && m.formulario && m.formulario !== 'CONSULTA' && m.formulario !== 'UNICONS' && typeof Form !== 'undefined' && Form.titulo(m.formulario)
        ? '<button type="button" class="sec sm" data-form="' + i + '" title="Abre ' + e(Form.titulo(m.formulario)) + '">📄 ' + e(Form.titulo(m.formulario)) + '</button>' : '') +
      (gerados[i] ? '<span class="sub" style="margin-left:8px">✔ gerado · <button type="button" class="lnk" data-vergerado="' + i + '">🖨 ver de novo</button></span>' : '') +
      '</div>';
    if (m && m.so_observacao && m.destino !== 'ENTREGA_CERT')
      h += '<div class="sub">Só gera o documento: não entra nas colunas de demanda do registro, vai para a descrição.</div>';
    if (m && m.destino === 'ENTREGA_CERT')
      h += '<div class="sub">A entrega vai como texto para a descrição (não há "entrega de certidão" na lista da coluna G do registro).</div>';
    h += exHtml(i, m);
    return h;
  }
  function slotRe(i) { const el = $('slot' + i); if (el) el.innerHTML = slotHtml(i); }

  function setDem(i, v) {
    const id = v ? Number(v) : null;
    estado.dem[i] = id;
    delete gerados[i]; // trocou a demanda: o "gerado" do slot não vale mais
    const m = id ? demandaPorId(id) : null;
    // Unipessoal já preenche nome/CPF do atendimento (como hoje); o resto começa vazio.
    estado.ex[i] = (m && m.destino === 'UNI') ? { nome: ativo.nome, cpf: ativo.cpf || '' } : {};
    if (m && m.destino === 'ENTREGA_CERT') { estado.ex[i] = { q: ativo.nome || '' }; certs = {}; }
    slotRe(i);
    [0, 1, 2, 3].forEach(k => { const el = $('slot' + k); if (el) el.classList.toggle('hide', !slotVis(k)); });
    if (m && m.destino === 'ENTREGA_CERT') certExBusca(i);
    gravarDepois();
  }

  // ---------- formulários (parte 3c: Consulta e Consulta Unipessoal) ----------
  function abreForm(i, fm) {
    const m = demandaPorId(estado.dem[i]);
    if (!m || !ativo) return;
    if (typeof Form === 'undefined') return App.aviso('A tela de formulários não carregou. Recarregue a página.', 'err');
    fm = fm || m.formulario;
    Form.abrir({
      form: fm,
      demanda: m.nome,
      atendimento_id: ativo.id,
      entrada: horaBR(ativo.entrada), // hora em que a pessoa entrou (Comparecimento)
      pessoa: { nome: ativo.nome, cpf: ativo.cpf },
      desc: estado.desc,
      extra: estado.ex[i] || {},
      // A Observação do Formulário de Consulta e a Descrição do atendimento são a mesma coisa.
      aoDescricao: txt => {
        estado.desc = txt;
        const d = $('desc'); if (d) d.value = txt;
        const s = $('descSum'); if (s) s.textContent = descSum();
        gravarDepois();
      },
      aoGerar: r => {
        if (fm === 'CONSULTA') {
          // a linha "Formulário de consulta: …" no fim da descrição, sem repetir
          estado.desc = Form.consultaNaDesc(estado.desc, r.f);
          const d = $('desc'); if (d) d.value = estado.desc;
          const s = $('descSum'); if (s) s.textContent = descSum();
        } else if (fm === 'UNICONS') {
          // Unipessoal: o que foi corrigido no formulário volta para o pedido do slot
          const ex = estado.ex[i] || (estado.ex[i] = {});
          const T = v => String(v == null ? '' : v).trim();
          ['nome', 'mae', 'nasc', 'tel', 'rua', 'num', 'comp'].forEach(k => { if (T(r.p[k])) ex[k] = T(r.p[k]); });
          if (T(r.p.cpf)) ex.cpf = T(r.p.cpf);
          const bz = T(r.p.bairro).toUpperCase();
          if (bz) {
            const lb = (UNI_LISTAS.BAIRROS || []).find(x => norm(x) === norm(bz));
            ex.bairro = lb || bz;
          }
          // a Observação vai para o fim da motivação ("dd/mm/aaaa texto", se já havia texto)
          const ob = T(r.f.obs).replace(/\s+/g, ' ');
          const mv = T(ex.motivacao);
          if (ob && norm(mv).indexOf(norm(ob)) < 0) {
            ex.motivacao = mv ? mv + '\n' + new Date().toLocaleDateString('pt-BR') + ' ' + ob : ob;
          }
          uniEndEx(i);
        } else if (fm === 'CERT') {
          // o que foi digitado no registro preenche DE QUEM / Telefone / Cidade do pedido
          const ex = estado.ex[i] || (estado.ex[i] = {});
          const put = (k, v) => { const t = String(v == null ? '' : v).trim(); if (t) ex[k] = t; };
          put('de_quem', r.f.rNome || r.p.nome);
          put('telefone', r.p.tel);
          put('cidade', r.f.cartorio);
        } else if (fm === 'DSF_CESTA' || fm === 'DSF_FRALDA') {
          // a decisão tomada no formulário aparece na demanda do atendimento
          const dec = String(r.f.decisao || '').trim();
          if (dec) (estado.ex[i] = estado.ex[i] || {}).situacao = dec;
        }
        gerados[i] = { id: r.id, nomeArq: r.nomeArq || '', titulo: r.titulo || '' };
        slotRe(i);
        gravarDepois();
      }
    });
  }

  // "Ver" um formulário gerado: refaz o PDF no ajudante. Enquanto abre, o botão mostra a
  // rodinha e novos cliques são ignorados (senão cada clique abria mais uma janela).
  // Trava de tempo de 90 s, igual à do "Gerar".
  let verAbrindo = 0;
  async function verGerado(i) {
    const g = gerados[i];
    if (!g || typeof Form === 'undefined') return;
    if (verAbrindo && Date.now() - verAbrindo < 90000) return;
    verAbrindo = Date.now();
    const b = document.querySelector('[data-vergerado="' + i + '"]');
    const txt = b ? b.innerHTML : '';
    if (b) { b.disabled = true; b.innerHTML = '<span class="spin"></span>Abrindo…'; }
    try {
      const r = await App.tarefa(() => BD.ajudante('formGerar', { id: g.id }));
      if (r) Form.mostrarPdf(r, g.titulo || 'Formulário');
    } finally {
      verAbrindo = 0;
      if (b && b.isConnected) { b.disabled = false; b.innerHTML = txt; }
    }
  }

  // ---------- campos extras de cada demanda ----------
  function exHtml(i, m) {
    if (!m) return '';
    const ex = estado.ex[i] || (estado.ex[i] = {});
    if (m.destino === 'CERT') {
      return '<div class="ex"><b>Certidão: complete os dados</b><div class="g3">' +
        '<div><label>DE QUEM</label><input data-i="' + i + '" data-k="de_quem" value="' + e(ex.de_quem || '') + '"></div>' +
        '<div><label>Telefone</label><input data-i="' + i + '" data-k="telefone" inputmode="tel" maxlength="15" placeholder="(00) 00000-0000" value="' + e(ex.telefone || '') + '"></div>' +
        '<div><label>Cidade</label><input data-i="' + i + '" data-k="cidade" value="' + e(ex.cidade || '') + '"></div></div></div>';
    }
    if (m.destino === 'UNI') return exUniHtml(i, m);
    if (m.destino === 'ENTREGA_CERT') return exEntregaHtml(i, m);
    if (m.destino === 'CESTA' || m.destino === 'FRALDA') {
      return '<div class="ex"><b>' + e(m.nome) + ': decisão (pode ficar para depois)</b>' +
        '<select data-i="' + i + '" data-k="situacao"><option value="">— decidir depois —</option>' +
        '<option' + (ex.situacao === 'DEFERIDO' ? ' selected' : '') + '>DEFERIDO</option>' +
        '<option' + (ex.situacao === 'INDEFERIDO' ? ' selected' : '') + '>INDEFERIDO</option></select></div>';
    }
    return '';
  }

  // As listas da Unipessoal vêm da configuração (parte futura). Enquanto não chegam, ficam
  // vazias: a pessoa digita o valor, que entra no topo da lista (não invento valores).
  const UNI_LISTAS = { BAIRROS: [], SETOR: [], SITUACAO: [], ATUALIZACAO: [], MOTIVO: [], STATUS: ['REABERTO'] };
  const UNI_PAR = []; // parentescos (datalist dos membros) — parte futura

  // Select com "—" no topo; um valor digitado que não está na lista entra no topo dela.
  // Enquanto a lista estiver vazia (ainda não vem da configuração), vira um campo de texto:
  // um select só com "—" não deixaria preencher nada.
  function selHtml(i, k, lista) {
    const ex = estado.ex[i] || (estado.ex[i] = {});
    if (!lista.length) return '<input data-i="' + i + '" data-k="' + k + '" value="' + e(ex[k] || '') + '">';
    const arr = (ex[k] && lista.indexOf(ex[k]) < 0) ? [ex[k]].concat(lista) : lista;
    return '<select data-i="' + i + '" data-k="' + k + '"><option value="">—</option>' +
      arr.map(v => '<option value="' + e(v) + '"' + (ex[k] === v ? ' selected' : '') + '>' + e(v) + '</option>').join('') + '</select>';
  }

  function exUniHtml(i, m) {
    const ex = estado.ex[i] || (estado.ex[i] = {});
    const av = ex.aba === 'AVER', nAba = av ? 'AVERIGUAÇÃO' : 'UNIPESSOAL';
    // Grade igual à da Unipessoal de hoje (.uniG): células .uc com rótulo pequeno em cima;
    // "w" = quantas colunas (de 3) a célula ocupa.
    const cel = (w, l, campo) => '<div class="uc' + (w > 1 ? ' s' + w : '') + '"><label>' + l + '</label>' + campo + '</div>';
    const t = (k, l, at, w) => cel(w || 1, l, '<input data-i="' + i + '" data-k="' + k + '" value="' + e(ex[k] || '') + '" ' + (at || '') + '>');
    const sl = (k, l, lista, w) => cel(w || 1, l, selHtml(i, k, lista));

    // "já consta na UNIPESSOAL": parte 8 (uniConsultarCpf). Enquanto não existe, fica vazio —
    // o pedido é só digitado. O quadro fica pronto para quando a consulta chegar.
    let ja = '';
    if (ex.jaConsta) {
      ja = '<div class="pr"><b>Este CPF já consta na ' + nAba + '</b> (linha ' + e(ex.jaConsta.linha) + ') · status atual: <b>' + e(ex.jaConsta.status || 'sem status') + '</b>' +
        (ex.jaConsta.atualizacao ? ' · última atualização ' + e(ex.jaConsta.atualizacao) : '') + '.<br>' +
        '<small>Nenhuma linha nova será criada: a existente é atualizada com os dados abaixo.</small></div>';
    }

    // só na Averiguação: a coluna AB e a tabela de membros 2 a 6.
    const abSel = av ? t('tipoAver', 'Averiguação / Revisão (coluna AB)', '', 3) : '';
    // A lista de membros só nasce na Averiguação (na Unipessoal não há membros adicionais).
    const mb = av ? (ex.membros = ex.membros || [{}, {}, {}, {}, {}]) : [];
    const mbH = av ? '<h3 style="margin:10px 0 4px">Outros moradores (membros 2 a 6)</h3><div style="overflow:auto"><table class="ctab"><tr><th>Nº</th><th>Nome</th><th style="width:110px">Nascimento</th><th style="width:130px">CPF</th><th style="width:120px">Parentesco</th></tr>' +
      mb.map((x, k) => '<tr><td>' + (k + 2) + '</td>' +
        '<td><input data-i="' + i + '" data-mem="' + k + '" data-k="nome" value="' + e(x.nome || '') + '"></td>' +
        '<td><input data-i="' + i + '" data-mem="' + k + '" data-k="nasc" inputmode="numeric" maxlength="10" placeholder="dd/mm/aaaa" value="' + e(x.nasc || '') + '"></td>' +
        '<td><input data-i="' + i + '" data-mem="' + k + '" data-k="cpf" inputmode="numeric" maxlength="14" value="' + e(x.cpf || '') + '"></td>' +
        '<td><input data-i="' + i + '" data-mem="' + k + '" data-k="par" list="dl_uniPar" value="' + e(x.par || '') + '"></td></tr>').join('') +
      '</table></div><datalist id="dl_uniPar">' + UNI_PAR.map(p => '<option value="' + e(p) + '">').join('') + '</datalist>' : '';

    return '<div class="ex">' +
      '<div class="row"><b>Entrevista domiciliar ' + nAba + '</b>' +
      '<button type="button" class="' + (av ? 'sec' : '') + ' sm" data-uniaba="' + i + '" data-aba="UNI" title="Onde o pedido vai ser gravado">Unipessoal</button>' +
      '<button type="button" class="' + (av ? '' : 'sec') + ' sm" data-uniaba="' + i + '" data-aba="AVER" title="Onde o pedido vai ser gravado">Averiguação</button>' +
      // 📎 Documentos: parte futura (escondido)
      '</div>' +
      ja +
      // A grade segue a distribuição da Unipessoal de hoje (3 colunas):
      // [status novo, só se já consta] · Nome (2) | CPF · Mãe (2) | Nascimento · Rua (2) | Número ·
      // Complemento | Bairro | Telefone · Setor | Situação | Atualização · Motivo | Motivação (2) · [AB, na Averiguação]
      '<div class="uniG">' +
      (ex.jaConsta ? sl('statusExistente', 'Novo status da linha', UNI_LISTAS.STATUS, 3) : '') +
      t('nome', 'Nome *', '', 2) + t('cpf', 'CPF *', 'inputmode="numeric" maxlength="14"') +
      t('mae', 'Mãe', '', 2) + t('nasc', 'Nascimento', 'inputmode="numeric" maxlength="10" placeholder="dd/mm/aaaa"') +
      t('rua', 'Rua / logradouro', '', 2) + t('num', 'Número', 'maxlength="12"') +
      t('comp', 'Complemento') + sl('bairro', 'Bairro', UNI_LISTAS.BAIRROS) +
      t('tel', 'Telefone', 'inputmode="tel" maxlength="15" placeholder="(00) 00000-0000"') +
      sl('setor', 'Setor', UNI_LISTAS.SETOR) + sl('situacao', 'Situação', UNI_LISTAS.SITUACAO) +
      sl('atualizacao', 'Atualização', UNI_LISTAS.ATUALIZACAO) +
      sl('motivo', 'Motivo', UNI_LISTAS.MOTIVO) +
      cel(2, 'Motivação', '<textarea data-i="' + i + '" data-k="motivacao" rows="2">' + e(ex.motivacao || '') + '</textarea>') +
      abSel +
      '</div>' + mbH + '</div>';
  }

  function uniAba(i, k) {
    const ex = estado.ex[i] || (estado.ex[i] = {});
    if (ex.aba === k) return;
    ex.aba = k;
    gravarDepois();
    slotRe(i);
  }

  function uniEndEx(i) {
    const ex = estado.ex[i] || (estado.ex[i] = {});
    const T = v => String(v || '').trim();
    ex.endereco = [T(ex.rua).toUpperCase(), T(ex.num) ? 'Nº ' + T(ex.num) : '', T(ex.comp).toUpperCase()].filter(Boolean).join(', ');
  }

  // ---------- entrega de certidão ----------
  function exEntregaHtml(i, m) {
    const ex = estado.ex[i] || (estado.ex[i] = {});
    return '<div class="ex"><b>Entrega de certidão</b>' +
      '<div class="row" style="margin-top:6px"><input id="ceq' + i + '" data-ceq="' + i + '" data-i="' + i + '" data-k="q" value="' + e(ex.q || '') + '" placeholder="Nome de quem pediu ou de quem é a certidão" style="margin:0;flex:1">' +
      '<button type="button" class="sec sm" data-cebusca="' + i + '">🔍 Buscar</button></div>' +
      '<div id="ceL' + i + '" class="sub" style="margin-top:6px">' + (ex.html || '') + '</div>' +
      (ex.certidao_id ? '<div class="feito">✔ ' + e(ex.certidao) + ' — entregue para ' + e(ex.entregue_para) + ' (vai para a descrição ao finalizar)</div>' : '') +
      '</div>';
  }

  async function certExBusca(i) {
    const ex = estado.ex[i] || (estado.ex[i] = {});
    const q = ($('ceq' + i).value || '').trim();
    ex.q = q;
    const el = $('ceL' + i);
    if (!el) return;
    if (q.replace(/\W/g, '').length < 3) { el.innerHTML = 'Digite pelo menos 3 letras do nome.'; return; }
    el.innerHTML = '<span class="spin"></span>Buscando…';
    const bus = async c => { const r = await BD.rpc('certidoes_buscar', { p_termo: q, p_campo: c }).catch(() => null); return (r && r.itens) || []; };
    const it = (await bus('B')).concat(await bus('C'));
    const vis = {}, l = it.filter(x => { if (vis[x.id]) return false; vis[x.id] = 1; return true; });
    certs = {}; l.forEach(x => { certs[x.id] = x; });
    const st = x => x.entrega && !/n[aã]o se aplica/i.test(x.entrega) ? 'entregue em ' + x.entrega + ' para ' + x.entregue_para : 'ainda não chegou';
    ex.html = l.length ? l.map(x =>
      '<div class="cd"><b>' + e(x.de_quem || x.quem_pediu) + '</b> <small class="sub">· pedida em ' + e(x.dia) + ' por ' + e(x.quem_pediu) + (x.cidade ? ' · ' + e(x.cidade) : '') + ' · ' + e(st(x)) + '</small>' +
      (x.entrega ? '' : '<div class="row" style="margin-top:6px"><input id="ace_' + x.id + '" value="' + e(ativo.nome) + '" placeholder="Entregue para" style="margin:0"><button type="button" class="ok sm" data-ceok="' + x.id + '" data-i="' + i + '">Entregar</button></div>') + '</div>').join('')
      : 'Nenhuma certidão com "' + e(q) + '" na aba CERTIDÕES. Confira a grafia e busque por outro nome (quem pediu ou de quem é).';
    el.innerHTML = ex.html;
    gravarDepois();
  }

  function certExOk(cid, i) {
    const x = certs[cid];
    const para = ($('ace_' + cid).value || '').trim();
    if (!x) return;
    if (!para) return App.aviso('Digite para quem a certidão foi entregue.', 'err');
    const ex = estado.ex[i] || (estado.ex[i] = {});
    ex.certidao_id = cid;
    ex.entregue_para = para;
    ex.certidao = x.de_quem || x.quem_pediu || '';
    ex.html = '';
    gravarDepois();
    slotRe(i);
  }

  // ---------- campo genérico do .ex (máscara + grava) ----------
  function campoMudou(t) {
    const i = Number(t.dataset.i), k = t.dataset.k;
    const ex = estado.ex[i] || (estado.ex[i] = {});
    // Campo da tabela de membros (Averiguação): vai para ex.membros[mem][k].
    if (t.dataset.mem !== undefined) {
      const mem = Number(t.dataset.mem);
      ex.membros = ex.membros || [{}, {}, {}, {}, {}];
      const mm = ex.membros[mem] || (ex.membros[mem] = {});
      if (k === 'cpf') t.value = maskCpf(t.value);
      else if (k === 'nasc') t.value = maskData(t.value);
      mm[k] = t.value;
      gravarDepois();
      return;
    }
    if (k === 'cpf') t.value = maskCpf(t.value);
    else if (k === 'tel' || k === 'telefone') t.value = maskTel(t.value);
    else if (k === 'nasc') t.value = maskData(t.value);
    ex[k] = t.value;
    if (k === 'rua' || k === 'num' || k === 'comp') uniEndEx(i);
    gravarDepois();
  }

  function descSum() {
    const t = String(estado.desc || '').trim().replace(/\s+/g, ' ');
    return t ? (t.length > 70 ? t.slice(0, 70) + '…' : t) : 'toque para escrever';
  }

  // ---------- monta o pedido ----------
  function payload() {
    const dems = [];
    for (let i = 0; i < 4; i++) {
      const id = estado.dem[i];
      if (!id) continue;
      const m = demandaPorId(id);
      if (!m) continue;
      // "html" (a lista do resultado da busca, com nomes de outras pessoas) e "q" (o texto buscado) são só
      // da tela: não vão para o banco, senão ficariam guardados na demanda e seguiriam para a planilha.
      const dados = Object.assign({}, estado.ex[i] || {});
      delete dados.html; delete dados.q;
      // Membros adicionais (2 a 6) e a coluna AB só existem na AVERIGUAÇÃO: no pedido da UNIPESSOAL
      // não vão, mesmo que tenham sido digitados antes de trocar a aba.
      if (dados.aba !== 'AVER') { delete dados.membros; delete dados.tipoAver; }
      dems.push({ demanda: id, dados: dados });
    }
    return { dems: dems, desc: (estado.desc || '').trim() };
  }

  // ---------- ações ----------
  async function salvarId() {
    const nome = $('anome').value.trim();
    const cpf = soDigitos($('acpf').value);
    if (nome.length < 2) return App.aviso('O nome não pode ficar vazio.', 'err');
    if (cpf && cpf.length !== 11) return App.aviso('O CPF precisa ter 11 números.', 'err');
    const r = await App.tarefa(() => BD.rpc('atd_corrigir', { p_atd: ativo.id, p_nome: nome, p_cpf: cpf || '' }));
    if (r) { $('idEd').classList.add('hide'); await recarregar(); }
  }

  async function finalizar() {
    const p = payload();
    if (estado.enc) return encaminhar(Number(estado.enc), p);
    if (!p.dems.length) return App.aviso('Escolha pelo menos uma demanda para finalizar. Se foi só uma orientação, use o botão Orientação.', 'err');
    // aviso antes de finalizar sem CPF
    const cpf = (ativo.cpf || '').replace(/\D/g, '');
    if (cpf.length !== 11 && !(await App.confirmar('Finalizar sem o CPF da pessoa? Sem ele, a base de pessoas, os alertas e os relatórios não acham o atendimento.', 'Finalizar sem CPF'))) return;
    const r = await App.tarefa(() => BD.rpc('atd_registrar', { p_atd: ativo.id, p_demandas: p.dems, p_descricao: p.desc || null }));
    if (r) fim(r);
  }

  async function encaminhar(st, p) {
    if (!p.dems.length && !(await App.confirmar('Encaminhar sem nenhuma demanda?\n\nEste atendimento NÃO vai para o REGISTRO (não conta como atendimento seu). A pessoa volta para a fila e o que você escreveu na descrição segue como observação para o colega.', 'Encaminhar sem registrar', true))) return;
    const r = await App.tarefa(() => BD.rpc('atd_encaminhar', { p_atd: ativo.id, p_classificacao: st, p_demandas: p.dems, p_descricao: p.desc || null }));
    if (r) fim(r);
  }

  async function liberar() {
    if (!(await App.confirmar('Desistir deste atendimento?\nA pessoa volta para a fila no mesmo lugar, e nada vai para o REGISTRO.', 'Desistir', true))) return;
    const r = await App.tarefa(() => BD.rpc('atd_devolver', { p_atd: ativo.id }));
    if (r) fim(r);
  }

  async function orientar() {
    if (!(await App.confirmar('Era só orientação?\nFecha como ATENDIDO TRIAGEM / ORIENTAÇÃO. O registro fica como atendimento administrativo, com a demanda ORIENTAÇÕES TRIAGEM; a descrição e as demandas marcadas vão para as observações.', 'Finalizar como orientação'))) return;
    const p = payload();
    const r = await App.tarefa(() => BD.rpc('atd_orientar', { p_atd: ativo.id, p_descricao: p.desc || null, p_demandas: p.dems }));
    if (r) fim(r);
  }

  function fim(r) {
    const a = ativo;
    rascApagar(a.id);
    // Finalizou: o histórico desta pessoa ganhou (ou mudou) um atendimento.
    if (typeof Alertas !== 'undefined') Alertas.limparHistorico(a && a.cpf);
    App.aviso(r.mensagem || 'Pronto.', 'ok');
    recarregar();
  }

  async function recarregar() {
    const r = await BD.rpc('meus_atendimentos');
    meus = (r && r.itens) || [];
    if (Fila.carregar) Fila.carregar();
    if (!meus.length) { inicio(el, App.ctx()); return; }
    ativo = meus.find(x => x.id === (ativo && ativo.id)) || meus[meus.length - 1];
    desenhar();
  }

  App.registrar({ id: 'atendimento', titulo: 'Início', pode: () => true, abrir: abrir });
  // ativoId: quem está aberto na ficha agora (a faixa amarela usa para saber se você já está nele).
  // selecionadaId: quem está em triagem (o cartão da fila usa para o selo "sel").
  return { abrir, ativoId: () => (modo === 'atd' && el && meus.length && ativo ? ativo.id : null), selecionadaId: () => (selecionada ? selecionada.id : null), presenca };
})();
