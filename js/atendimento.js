/* =====================================================================================
   atendimento.js — a aba "Atendimento": a ficha de quem estou atendendo.
   Mostra os atendimentos abertos meus (meus_atendimentos), cada um com:
     • nome e CPF (corrigíveis enquanto aberto);
     • os 4 campos de demanda (G..J) + as demandas "só observação", com os dados de cada
       destino (certidão, DSF, Unipessoal, entrega de certidão);
     • a descrição (com rascunho no navegador por 12 h);
     • Finalizar · Encaminhar · Devolver · Orientação.
   Quem decide se pode gravar é o banco (07-fila.sql); aqui a tela só monta o pedido.
   ===================================================================================== */
const Atendimento = (() => {
  const e = App.esc;
  const $ = id => document.getElementById(id);

  let el = null;
  let meus = [];        // meus_atendimentos().itens
  let ativo = null;     // o atendimento aberto agora
  let demandas = [];    // lista de demandas (do tipo do atendimento)
  let classes = [];     // classificações (para encaminhar)

  // ---------- rascunho (12 h) ----------
  const RASC = 12 * 3600000;
  function rascChave(id) { return 'cras_rasc_atd_' + id; }
  function rascLer(id) {
    try {
      const o = JSON.parse(localStorage.getItem(rascChave(id)) || '{}');
      if (o._em && Date.now() - o._em > RASC) { localStorage.removeItem(rascChave(id)); return {}; }
      return o;
    } catch (e) { return {}; }
  }
  function rascGravar(id, o) {
    try { o._em = Date.now(); localStorage.setItem(rascChave(id), JSON.stringify(o)); } catch (e) { }
  }
  function rascApagar(id) { try { localStorage.removeItem(rascChave(id)); } catch (e) { } }

  // ---------- utilidades ----------
  function soDigitos(s) { return String(s || '').replace(/\D/g, ''); }
  function cpfMascara(s) {
    s = soDigitos(s);
    return s.length === 11 ? s.slice(0, 3) + '.' + s.slice(3, 6) + '.' + s.slice(6, 9) + '-' + s.slice(9) : s;
  }
  function debounce(fn, ms) { let t = null; return function () { const a = arguments; clearTimeout(t); t = setTimeout(() => fn.apply(null, a), ms); }; }

  // ---------- carregar ----------
  async function abrir(elemento, ctx, d) {
    el = elemento;
    const r = await App.tarefa(() => BD.rpc('meus_atendimentos'));
    meus = (r && r.itens) || [];
    if (!meus.length) {
      el.innerHTML = '<div class="card"><h2>Atendimento</h2><p class="mut">Você não está atendendo ninguém agora.</p>' +
        '<p>Use a fila à esquerda: clique em <b>Atender</b> num cartão para começar.</p></div>';
      return;
    }
    demandas = await Fila.demandas().catch(() => []);
    classes = await Fila.classificacoes(true).catch(() => []);
    ativo = meus.find(x => x.id === (d && d.atdId)) || meus[meus.length - 1];
    desenhar();
  }

  function desenhar() {
    if (!el || !meus.length) return;
    const tabs = meus.map(a =>
      '<button type="button" data-tab="' + e(a.id) + '"' + (a.id === ativo.id ? ' class="on"' : '') + '>' + e(a.nome) + '</button>').join('');
    el.innerHTML = '<div class="ficha"><div class="cab"><h2>Atendimento</h2></div>' +
      (meus.length > 1 ? '<div class="subnav" style="margin:0 0 12px">' + tabs + '</div>' : '') +
      '<div id="atdFicha"></div></div>';
    el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { ativo = meus.find(x => x.id === b.dataset.tab); desenhar(); });
    desenhaFicha();
  }

  function desenhaFicha() {
    const a = ativo, r = rascLer(a.id);
    const alvo = $('atdFicha');
    const normais = demandas.filter(d => podeVer(d, a) && !d.so_observacao);
    const soObs = demandas.filter(d => podeVer(d, a) && d.so_observacao);
    const slots = r.slots || [null, null, null, null];
    const soObsSel = r.soObs || [];
    const soObsDados = r.soObsDados || {};

    alvo.innerHTML =
      '<div class="card">' +
      '<div class="row" style="align-items:flex-start">' +
      '<div class="cresce"><b style="font-size:20px">' + e(a.nome) + '</b>' +
      '<div class="mut" style="font-size:14px">' + (a.cpf ? e(cpfMascara(a.cpf)) : 'sem CPF') +
      ' · ' + e(a.tipo === 'PSICO' ? 'psicossocial' : 'administrativo') +
      (a.numero ? ' · nº ' + e(a.numero) : '') + ' · chegou ' + e(horaDe(a.entrada)) + '</div></div>' +
      '<button type="button" class="sec sm" id="atdCorrige">Corrigir dados</button></div>' +
      '<hr style="border:0;border-top:1px solid var(--bd);margin:12px 0">' +

      '<h3>Demandas</h3>' +
      '<div class="dica">Escolha até 4 (campos do REGISTRO). As "só observação" vão na descrição e não contam nesse limite.</div>' +
      '<div id="atdSlots"></div>' +
      (soObs.length ? '<h3>Também marcado (só observação)</h3><div class="cbs" id="atdSoObs"></div>' : '') +

      '<h3>Descrição</h3><textarea id="atdDesc" rows="4" placeholder="O que foi feito, orientações…">' + e(r.descricao || a.descricao || '') + '</textarea></div>' +
      '<div class="finBar"><div class="row">' +
      '<label for="atdEncClass" style="margin:0">Encaminhar para</label>' +
      '<select id="atdEncClass" class="cresce" style="margin:0">' + classes.map(c => '<option value="' + c.id + '"' + (r.encClass === c.id ? ' selected' : '') + '>' + e(c.nome) + '</option>').join('') + '</select></div>' +
      '<div class="acs">' +
      '<button type="button" id="atdFim">Finalizar</button>' +
      '<button type="button" class="sec" id="atdEnc">Encaminhar</button>' +
      '<button type="button" class="sec" id="atdOrient">Orientação</button>' +
      '<button type="button" class="dang" id="atdDev">Devolver</button></div></div>';

    $('atdCorrige').onclick = () => corrige(a);
    // slots de demanda
    const caixaSlots = $('atdSlots');
    for (let k = 0; k < 4; k++) {
      const sel = slots[k];
      caixaSlots.insertAdjacentHTML('beforeend',
        '<div class="slot"><span class="num">' + ['G', 'H', 'I', 'J'][k] + '</span>' +
        '<div class="sg"><select id="atdSlot' + k + '" data-k="' + k + '"><option value="">— vazio —</option>' +
        normais.map(d => {
          const escolhidoEmOutro = slots.some((s, j) => j !== k && s === d.id);
          return '<option value="' + d.id + '"' + (sel === d.id ? ' selected' : '') +
            (escolhidoEmOutro && d.destino !== 'CERT' ? ' disabled' : '') + '>' + e(d.nome) + '</option>';
        }).join('') + '</select>' +
        '<div class="destino hide" id="atdDest' + k + '"></div></div></div>');
      $('atdSlot' + k).addEventListener('change', () => { aoSlot(k); });
    }
    for (let k = 0; k < 4; k++) pintaDestino(k);
    // só observação
    if (soObs.length) {
      const repetiveis = soObs.filter(d => d.formulario === 'EXCPES' || d.formulario === 'EXCFAM');
      const simples = soObs.filter(d => d.formulario !== 'EXCPES' && d.formulario !== 'EXCFAM');
      let html = '';
      if (simples.length) {
        html += simples.map(d =>
          '<label class="cb"><input type="checkbox" data-sobs="' + d.id + '"' + (soObsSel.indexOf(d.id) >= 0 ? ' checked' : '') + '> ' + e(d.nome) + '</label>').join('');
      }
      if (repetiveis.length) {
        html += repetiveis.map(d => {
          const n = soObsSel.filter(x => x === d.id).length;
          return '<div class="row" style="align-items:center;gap:8px;margin:4px 0"><span style="flex:1">' + e(d.nome) + '</span>' +
            '<button type="button" class="sec sm" data-sobsmenos="' + d.id + '" title="Uma a menos">−</button>' +
            '<b data-sobsn="' + d.id + '" style="min-width:22px;text-align:center">' + n + '</b>' +
            '<button type="button" class="sec sm" data-sobsmais="' + d.id + '" title="Mais uma">+</button></div>';
        }).join('');
      }
      $('atdSoObs').innerHTML = html;
      $('atdSoObs').querySelectorAll('[data-sobs]').forEach(cb => cb.addEventListener('change', aoSoObs));
      $('atdSoObs').querySelectorAll('[data-sobsmais]').forEach(b => b.addEventListener('click', () => sobsMudar(Number(b.dataset.sobsmais), +1)));
      $('atdSoObs').querySelectorAll('[data-sobsmenos]').forEach(b => b.addEventListener('click', () => sobsMudar(Number(b.dataset.sobsmenos), -1)));
      // entrega de certidão: busca
      const entrega = soObs.find(d => d.destino === 'ENTREGA_CERT');
      if (entrega) {
        const marcado = soObsSel.indexOf(entrega.id) >= 0;
        const ed = soObsDados[entrega.id] || {};
        certEscolhida = ed.certidao_id || null;
        $('atdSoObs').insertAdjacentHTML('beforeend',
          '<div id="atdEntrega" class="destino' + (marcado ? '' : ' hide') + '" style="grid-column:1/-1">' +
          '<div class="row"><select id="atdCertCampo" style="max-width:160px;margin:0"><option value="B">Quem pediu</option><option value="C">De quem é</option></select>' +
          '<input id="atdCertBusca" class="cresce" placeholder="Buscar certidão…" style="margin:0"></div>' +
          '<div class="buscaResult" id="atdCertRes"></div>' +
          '<label for="atdEntregue">Entregue para</label><input id="atdEntregue" value="' + e(ed.entregue_para || '') + '"></div>');
        $('atdCertBusca').addEventListener('input', debounce(buscaCertidao, 350));
        $('atdCertCampo').addEventListener('change', buscaCertidao);
      }
    }
    // descrição
    $('atdDesc').addEventListener('input', debounce(gravarRasc, 500));
    $('atdEncClass').addEventListener('change', gravarRasc);
    $('atdFim').onclick = () => acao('registrar');
    $('atdEnc').onclick = () => acao('encaminhar');
    $('atdOrient').onclick = () => acao('orientar');
    $('atdDev').onclick = () => acao('devolver');
  }

  // Quais demandas aparecem para escolher. A regra é a do banco (atd_registrar_comp_):
  // só as "só técnico" ficam de fora quando o atendimento não é psicossocial. O "tipo" da demanda
  // NÃO filtra: o técnico também escolhe certidão/Unipessoal, e o administrativo escolhe VISITA DOMICILIAR.
  function podeVer(d, a) {
    return d.ativa && !d.automatica && (!d.so_tecnico || a.tipo === 'PSICO');
  }

  // ---------- destino (dados extras de cada demanda) ----------
  function demandaPorId(id) { return demandas.find(d => d.id === id); }
  function pintaDestino(k) {
    const caixa = $('atdDest' + k);
    if (!caixa) return;
    const id = Number($('atdSlot' + k).value);
    const d = demandaPorId(id);
    const r = rascLer(ativo.id);
    const dado = (r.slotDados && r.slotDados[k]) || {};
    caixa.classList.toggle('hide', !d || !d.destino);
    if (!d || !d.destino) { caixa.innerHTML = ''; return; }
    if (d.destino === 'CERT') {
      caixa.innerHTML = '<div class="row"><input id="atdD' + k + 'Quem" placeholder="De quem é a certidão" value="' + e(dado.de_quem || '') + '" style="margin:0">' +
        '<input id="atdD' + k + 'Tel" placeholder="Telefone" value="' + e(dado.telefone || '') + '" style="margin:0">' +
        '<input id="atdD' + k + 'Cid" placeholder="Cidade" value="' + e(dado.cidade || '') + '" style="margin:0"></div>';
    } else if (d.destino === 'UNI') {
      caixa.innerHTML =
        '<label for="atdD' + k + 'Aba">Cadastro</label><select id="atdD' + k + 'Aba" style="margin:0 0 6px">' +
        '<option value="UNIPESSOAL"' + (dado.aba !== 'AVERIGUAÇÃO' ? ' selected' : '') + '>UNIPESSOAL</option>' +
        '<option value="AVERIGUAÇÃO"' + (dado.aba === 'AVERIGUAÇÃO' ? ' selected' : '') + '>AVERIGUAÇÃO</option></select>' +
        '<div class="row"><input id="atdD' + k + 'Tel" placeholder="Telefone" value="' + e(dado.telefone || '') + '">' +
        '<input id="atdD' + k + 'Bairro" placeholder="Bairro" value="' + e(dado.bairro || '') + '"></div>' +
        '<input id="atdD' + k + 'End" placeholder="Endereço" value="' + e(dado.endereco || '') + '">' +
        '<input id="atdD' + k + 'Sit" placeholder="Situação" value="' + e(dado.situacao || '') + '">' +
        '<input id="atdD' + k + 'Mot" placeholder="Motivo" value="' + e(dado.motivo || '') + '">' +
        '<input id="atdD' + k + 'Motv" placeholder="Motivação" value="' + e(dado.motivacao || '') + '">';
    } else if (d.destino === 'CESTA' || d.destino === 'FRALDA') {
      caixa.innerHTML = '<input id="atdD' + k + 'Sit" placeholder="Situação" value="' + e(dado.situacao || '') + '">';
    }
    caixa.querySelectorAll('input,select').forEach(i => i.addEventListener('input', gravarRasc));
    caixa.querySelectorAll('select').forEach(i => i.addEventListener('change', gravarRasc));
  }
  function destinoLer(k) {
    const id = Number($('atdSlot' + k).value);
    const d = demandaPorId(id);
    if (!d || !d.destino) return {};
    const g = p => { const i = $('atdD' + k + p); return i ? i.value.trim() : ''; };
    if (d.destino === 'CERT') return { de_quem: g('Quem'), telefone: g('Tel'), cidade: g('Cid') };
    if (d.destino === 'UNI') return { aba: g('Aba'), telefone: g('Tel'), bairro: g('Bairro'), endereco: g('End'), situacao: g('Sit'), motivo: g('Mot'), motivacao: g('Motv') };
    return { situacao: g('Sit') };
  }

  function aoSlot(k) {
    const r = rascLer(ativo.id);
    const slots = r.slots || [null, null, null, null];
    slots[k] = Number($('atdSlot' + k).value) || null;
    r.slots = slots;
    rascGravar(ativo.id, r);
    // re-desenha os selects para desabilitar duplicadas
    const normais = demandas.filter(d => podeVer(d, ativo) && !d.so_observacao);
    for (let j = 0; j < 4; j++) {
      const sj = $('atdSlot' + j); if (!sj) continue;
      const atual = sj.value;
      sj.innerHTML = '<option value="">— vazio —</option>' + normais.map(d =>
        '<option value="' + d.id + '"' + (Number(atual) === d.id ? ' selected' : '') +
        (slots.some((s, jj) => jj !== j && s === d.id) && d.destino !== 'CERT' ? ' disabled' : '') + '>' + e(d.nome) + '</option>').join('');
    }
    pintaDestino(k);
    gravarRasc();
  }
  function aoSoObs() {
    const r = rascLer(ativo.id);
    // mantém as repetíveis (contadores) e refaz as simples (checkboxes)
    const rep = demandas.filter(d => d.formulario === 'EXCPES' || d.formulario === 'EXCFAM').map(d => d.id);
    const mantem = (r.soObs || []).filter(id => rep.indexOf(id) >= 0);
    const marcadas = Array.from($('atdSoObs').querySelectorAll('[data-sobs]:checked')).map(cb => Number(cb.dataset.sobs));
    r.soObs = mantem.concat(marcadas);
    rascGravar(ativo.id, r);
    // mostra/esconde a entrega de certidão
    const entrega = demandas.find(d => d.destino === 'ENTREGA_CERT');
    const box = $('atdEntrega');
    if (entrega && box) box.classList.toggle('hide', marcadas.indexOf(entrega.id) < 0);
  }
  // Exclusão (família/pessoa) pode repetir: quantas vezes foi marcada.
  function sobsMudar(id, delta) {
    const r = rascLer(ativo.id);
    let arr = r.soObs || [];
    const n = arr.filter(x => x === id).length;
    const novo = Math.max(0, Math.min(10, n + delta));
    arr = arr.filter(x => x !== id);
    for (let i = 0; i < novo; i++) arr.push(id);
    r.soObs = arr;
    rascGravar(ativo.id, r);
    const alvo = document.querySelector('[data-sobsn="' + id + '"]');
    if (alvo) alvo.textContent = novo;
  }

  // ---------- busca de certidão (entrega) ----------
  let certEscolhida = null;
  async function buscaCertidao() {
    const termo = $('atdCertBusca').value.trim();
    const campo = $('atdCertCampo') ? $('atdCertCampo').value : 'B';
    const res = $('atdCertRes');
    if (termo.length < 3) { res.innerHTML = ''; return; }
    const r = await BD.rpc('certidoes_buscar', { p_termo: termo, p_campo: campo }).catch(() => null);
    const itens = (r && r.itens) || [];
    res.innerHTML = itens.length ? itens.map(c => {
      const ja = c.entrega || c.entregue_para;
      return '<div class="lin' + (ja ? ' apagado' : '') + (certEscolhida === c.id ? ' sel' : '') + '" data-cid="' + c.id + '">' +
        '<div class="txt"><b>' + e(c.quem_pediu) + '</b><small>' + e(c.de_quem || '') + ' · ' + e(c.cidade || '') + (ja ? ' · já entregue' : '') + '</small></div></div>';
    }).join('') : '<p class="mut" style="margin:8px">Nada encontrado. Confira o nome ou atualize o índice.</p>';
    res.querySelectorAll('[data-cid]').forEach(li => li.onclick = () => {
      certEscolhida = Number(li.dataset.cid);
      res.querySelectorAll('.lin').forEach(x => x.classList.toggle('sel', x.dataset.cid === String(certEscolhida)));
      gravarRasc();
    });
  }

  // ---------- rascunho ----------
  function gravarRasc() {
    if (!ativo) return;
    const r = rascLer(ativo.id);
    r.descricao = $('atdDesc') ? $('atdDesc').value : (r.descricao || '');
    const slots = [null, null, null, null];
    for (let k = 0; k < 4; k++) { const s = $('atdSlot' + k); slots[k] = s ? (Number(s.value) || null) : (r.slots || [])[k]; }
    r.slots = slots;
    const slotDados = {};
    for (let k = 0; k < 4; k++) if (slots[k]) slotDados[k] = destinoLer(k);
    r.slotDados = slotDados;
    const encSel = $('atdEncClass'); if (encSel) r.encClass = Number(encSel.value);
    const soObsDados = r.soObsDados || {};
    const entrega = demandas.find(d => d.destino === 'ENTREGA_CERT');
    if (entrega && $('atdEntregue')) {
      soObsDados[entrega.id] = { entregue_para: $('atdEntregue').value.trim(), certidao_id: certEscolhida };
    }
    r.soObsDados = soObsDados;
    rascGravar(ativo.id, r);
  }

  // ---------- monta o pedido de demandas (lê a tela, não o rascunho) ----------
  function montaDemandas() {
    const arr = [];
    for (let k = 0; k < 4; k++) {
      const sel = $('atdSlot' + k);
      const id = sel ? (Number(sel.value) || null) : null;
      if (!id) continue;
      const d = demandaPorId(id);
      if (!d) continue;
      arr.push({ demanda: id, campo: k + 1, dados: destinoLer(k) });
    }
    // "só observação": a lista tem repetição (exclusão marcada N vezes).
    const r = rascLer(ativo.id);
    (r.soObs || []).forEach(id => {
      const d = demandaPorId(id);
      if (!d) return;
      let dados = {};
      if (d.destino === 'ENTREGA_CERT') {
        dados = {
          entregue_para: $('atdEntregue') ? $('atdEntregue').value.trim() : '',
          certidao_id: certEscolhida
        };
      }
      arr.push({ demanda: id, dados: dados });
    });
    return arr;
  }

  // ---------- ações ----------
  async function acao(qual) {
    const a = ativo;
    const d = montaDemandas();
    const desc = ($('atdDesc') ? $('atdDesc').value : '').trim();
    if (qual === 'devolver') {
      const ok = await App.confirmar('Devolver ' + a.nome + ' para a fila (sem registrar)?', 'Devolver', true);
      if (!ok) return;
      const r = await App.tarefa(() => BD.rpc('atd_devolver', { p_atd: a.id }));
      if (r) { rascApagar(a.id); App.aviso(r.mensagem || 'Pessoa devolvida.', 'ok'); await recarregar(); }
      return;
    }
    if (qual === 'registrar' && !d.length) return App.aviso('Escolha pelo menos uma demanda para finalizar.', 'err');
    // Encaminhar SEM demanda é permitido (decisão do Irving): o atendimento é cancelado, nada vai para o
    // REGISTRO e a descrição vira a observação da triagem para o colega. Por isso pergunta antes.
    if (qual === 'encaminhar' && !d.length) {
      const ok = await App.confirmar('Encaminhar sem demanda? Este atendimento NÃO vai para o REGISTRO; ' +
        'a descrição fica como observação para o colega.', 'Encaminhar');
      if (!ok) return;
    }
    if (qual === 'registrar') {
      const r = await App.tarefa(() => BD.rpc('atd_registrar', { p_atd: a.id, p_demandas: d, p_descricao: desc || null }));
      if (r) { rascApagar(a.id); App.aviso(r.mensagem || 'Finalizado.', 'ok'); await recarregar(); }
    } else if (qual === 'encaminhar') {
      const cls = Number($('atdEncClass').value);
      if (!cls) return App.aviso('Escolha para onde encaminhar.', 'err');
      const r = await App.tarefa(() => BD.rpc('atd_encaminhar', { p_atd: a.id, p_classificacao: cls, p_demandas: d, p_descricao: desc || null }));
      if (r) { rascApagar(a.id); App.aviso(r.mensagem || 'Encaminhado.', 'ok'); await recarregar(); }
    } else if (qual === 'orientar') {
      const r = await App.tarefa(() => BD.rpc('atd_orientar', { p_atd: a.id, p_descricao: desc || null, p_demandas: d }));
      if (r) { rascApagar(a.id); App.aviso(r.mensagem || 'Orientação registrada.', 'ok'); await recarregar(); }
    }
  }
  async function recarregar() {
    const r = await BD.rpc('meus_atendimentos');
    meus = (r && r.itens) || [];
    if (Fila.carregar) Fila.carregar();
    if (!meus.length) { el.innerHTML = '<div class="card"><h2>Atendimento</h2><p class="mut">Você não está atendendo ninguém agora.</p></div>'; return; }
    ativo = meus.find(x => x.id === (ativo && ativo.id)) || meus[meus.length - 1];
    desenhar();
  }

  // ---------- corrigir nome/CPF ----------
  function corrige(a) {
    const j = App.janela('<h2>Corrigir dados</h2>' +
      '<label for="cNome">Nome</label><input id="cNome" value="' + e(a.nome) + '">' +
      '<label for="cCpf">CPF (em branco = apagar)</label><input id="cCpf" inputmode="numeric" maxlength="14" value="' + e(a.cpf ? cpfMascara(a.cpf) : '') + '">' +
      '<div class="row fim"><button type="button" class="sec" data-n>Cancelar</button><button type="button" data-s>Salvar</button></div>');
    const q = s => j.el.querySelector(s);
    q('#cCpf').addEventListener('input', ev => { ev.target.value = cpfMascara(soDigitos(ev.target.value)); });
    q('[data-n]').onclick = j.fechar;
    q('[data-s]').onclick = async () => {
      const nome = q('#cNome').value.trim();
      const cpf = soDigitos(q('#cCpf').value);
      if (nome.length < 2) return App.aviso('O nome não pode ficar vazio.', 'err');
      if (cpf && cpf.length !== 11) return App.aviso('O CPF precisa ter 11 números.', 'err');
      q('[data-s]').disabled = true;
      const r = await App.tarefa(() => BD.rpc('atd_corrigir', { p_atd: a.id, p_nome: nome, p_cpf: cpf || '' }));
      q('[data-s]').disabled = false;
      if (r) { j.fechar(); await recarregar(); }
    };
  }

  function horaDe(iso) { const d = new Date(iso); return isNaN(d) ? '' : String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }

  App.registrar({ id: 'atendimento', titulo: 'Atendimento', pode: () => true, abrir: abrir });
  return { abrir };
})();
