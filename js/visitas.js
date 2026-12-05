/* =====================================================================================
   visitas.js — PARTE 5b: a janela "Lançar visita" e o "DSF direto".
   É o rVis/novoDsf do sistema antigo (Index.html antigo, rVis ~1155 e novoDsf ~1422),
   com a mesma cara e os mesmos campos:
     • várias linhas de visita de uma vez (＋ Visita), com Tipo (entrevista domiciliar para
       o administrativo, visita domiciliar para o psicossocial), CPF, Nome, Cadastro
       (só ADM), Pró-Pão e Descrição;
     • uma aba "DSF direto" (cesta/fralda, só para quem pode psicossocial), com a decisão
       que pode ficar para depois.
   O que ficou diferente do antigo (e por quê):
     • o antigo perguntava se o cadastro ia para a UNIPESSOAL ou a AVERIGUAÇÃO; aqui o
       ajudante atualiza as DUAS (decisão do Irving, na revisão da 5a), então a escolha
       não existe mais;
     • o DSF não abre o formulário sozinho (o formulário é da parte 5c); ele avisa que foi
       lançado. A DSF CONCLUÍDO é preenchida pelo ajudante.
   A proteção de verdade é do banco (visitas_lancar/dsf_direto conferem a sessão, o tipo e o
   CPF do cadastro). Aqui só evitamos o pedido que já sabemos que vai falhar.
   ===================================================================================== */
const Visitas = (() => {
  const e = App.esc;
  const $ = id => document.getElementById(id);
  const soDigitos = v => String(v || '').replace(/\D/g, '');

  function maskCpf(v) {
    const d = soDigitos(v).slice(0, 11);
    return d.length > 9 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{1,2})/, '$1.$2.$3-$4')
      : d.length > 6 ? d.replace(/(\d{3})(\d{3})(\d{1,3})/, '$1.$2.$3')
        : d.length > 3 ? d.replace(/(\d{3})(\d{1,3})/, '$1.$2') : d;
  }

  function perfil() { return String((App.ctx().usuario || {}).perfil || ''); }
  /** A mesma regra do servidor: GERAL faz os dois; OFICIAL só o administrativo; PSICOSSOCIAL só o psicossocial. */
  function podeTipo(t) {
    const p = perfil();
    return p === 'GERAL' || (p === 'OFICIAL' && t === 'ADM') || (p === 'PSICOSSOCIAL' && t === 'PSICO');
  }
  function tipos() {
    return [['ADM', 'Entrevista domiciliar'], ['PSICO', 'Visita domiciliar']].filter(t => podeTipo(t[0]));
  }
  function nova() {
    return { nome: '', cpf: '', tipo: (tipos()[0] || ['ADM'])[0], cadastro: '', propao: false, descricao: '' };
  }

  let jan = null;        // a janela aberta
  let el = null;         // onde ela desenha
  let aba = 'visita';    // 'visita' | 'dsf'
  let linhas = [];       // as visitas do formulário
  let trava = 0;         // 90 s, para o clique duplo não lançar duas vezes

  // ---------- abrir ----------
  function abrirLancar() {
    aba = 'visita';
    linhas = [nova()];
    jan = App.janela('', true);
    el = jan.el;
    desenha();
  }

  function fechar() {
    if (!jan) return;
    const j = jan;
    jan = null;
    el = null;
    try { j.fechar(); } catch (erro) { }
  }

  // ---------- desenhar ----------
  function desenha() {
    if (!el) return;
    const T = tipos();
    if (!T.length) {
      el.innerHTML = '<h2>Lançar visita</h2><p class="sub">A sua conta não pode lançar visita.</p>' +
        '<div class="acs"><button type="button" class="sec" data-fechar>Fechar</button></div>';
      liga();
      return;
    }
    const cab =
      '<div class="row" style="align-items:center"><h2 style="margin:0;flex:1">Lançar visita</h2>' +
        '<button type="button" class="sec sm" data-fechar>Fechar</button></div>' +
      (podeTipo('PSICO')
        ? '<div class="lado" style="max-width:430px;margin-bottom:10px">' +
            [['visita', 'Visitas'], ['dsf', 'DSF direto']]
              .map(t => '<button type="button" data-aba="' + t[0] + '"' + (aba === t[0] ? ' class="on"' : '') + '>' + t[1] + '</button>').join('') +
          '</div>'
        : '');

    if (aba === 'dsf') {
      el.innerHTML = cab + dsfHtml();
      liga();
      return;
    }

    el.innerHTML = cab +
      '<p class="sub">Entram no fluxo do dia já como ATENDIDO, sem triagem, e o registro é gravado. ' +
      'O cadastro (novo ou atualização) precisa do CPF e marca a Unipessoal.</p>' +
      linhas.map((v, i) => linhaHtml(v, i, T)).join('') +
      '<div class="acs"><button type="button" class="sec" data-mais>＋ Visita</button>' +
        '<button type="button" class="ok" data-lancar>Lançar ' + (linhas.length > 1 ? 'todas' : 'visita') + '</button></div>';
    liga();
  }

  function linhaHtml(v, i, T) {
    const ad = v.tipo === 'ADM';
    return '<div class="slot"><div class="row"><small class="sub">Linha ' + (i + 1) + '</small><span style="flex:1"></span>' +
        (linhas.length > 1 ? '<button type="button" class="lnk sm" data-rm="' + i + '">remover</button>' : '') + '</div>' +
      '<div class="g2">' +
        '<div><label>CPF (opcional)</label><input data-campo="cpf" data-i="' + i + '" inputmode="numeric" maxlength="14" ' +
          'placeholder="000.000.000-00" value="' + e(maskCpf(v.cpf)) + '"></div>' +
        '<div><label>Nome *</label><input data-campo="nome" data-i="' + i + '" value="' + e(v.nome) + '"></div>' +
        '<div><label>Tipo</label><select data-campo="tipo" data-i="' + i + '">' +
          T.map(t => '<option value="' + t[0] + '"' + (v.tipo === t[0] ? ' selected' : '') + '>' + e(t[1]) + '</option>').join('') +
          '</select>' +
          (ad
            ? '<label>Cadastro</label><select data-campo="cadastro" data-i="' + i + '"><option value="">—</option>' +
                ['CADASTRO NOVO', 'ATUALIZAÇÃO DE CADASTRO']
                  .map(c => '<option' + (v.cadastro === c ? ' selected' : '') + '>' + c + '</option>').join('') +
              '</select>'
            : '') +
        '</div>' +
        '<div><label>' + (ad ? 'Pró-Pão' : 'Demanda') + '</label>' +
          '<select data-campo="propao" data-i="' + i + '"><option value="">—</option>' +
            '<option value="1"' + (v.propao ? ' selected' : '') + '>PRÓ-PÃO</option></select>' +
          '<label>Descrição (opcional)</label><input data-campo="descricao" data-i="' + i + '" maxlength="1500" value="' + e(v.descricao) + '">' +
        '</div>' +
      '</div></div>';
  }

  function dsfHtml() {
    return '<p class="sub">Entra no dia como atendido (igual visita), grava o registro e a DSF CONCLUÍDO.</p>' +
      '<div class="g2">' +
        '<div><label>Nome *</label><input id="vdNome"></div>' +
        '<div><label>CPF</label><input id="vdCpf" inputmode="numeric" maxlength="14" placeholder="000.000.000-00"></div>' +
        '<div><label>Tipo</label><select id="vdTipo"><option value="CESTA">Cesta básica</option><option value="FRALDA">Fralda</option></select></div>' +
        '<div><label>Decisão (pode ficar para depois)</label><select id="vdSit">' +
          '<option value="">— decidir depois —</option><option>DEFERIDO</option><option>INDEFERIDO</option></select></div>' +
      '</div>' +
      '<label>Descrição (opcional)</label><input id="vdDesc" maxlength="1500">' +
      '<div class="acs"><button type="button" class="ok" data-dsf>Lançar DSF</button>' +
        '<button type="button" class="sec" data-fechar>Cancelar</button></div>';
  }

  // ---------- ligar os campos ----------
  function liga() {
    el.querySelectorAll('[data-fechar]').forEach(b => { b.onclick = fechar; });
    el.querySelectorAll('[data-aba]').forEach(b => {
      b.onclick = () => { aba = b.dataset.aba; desenha(); };
    });
    el.querySelectorAll('[data-campo]').forEach(x => {
      const i = Number(x.dataset.i), k = x.dataset.campo;
      const ev = x.tagName === 'SELECT' ? 'change' : 'input';
      x.addEventListener(ev, () => {
        if (k === 'cpf') x.value = maskCpf(x.value);
        linhas[i][k] = k === 'propao' ? x.value === '1' : x.value;
      });
      // Trocar o tipo muda os campos (cadastro só existe no administrativo): o cadastro
      // escolhido não vale para o outro tipo, como no sistema antigo.
      if (k === 'tipo') x.addEventListener('change', () => { linhas[i].cadastro = ''; desenha(); });
    });
    el.querySelectorAll('[data-mais]').forEach(b => {
      b.onclick = () => { linhas.push(nova()); desenha(); };
    });
    el.querySelectorAll('[data-rm]').forEach(b => {
      b.onclick = () => { linhas.splice(Number(b.dataset.rm), 1); desenha(); };
    });
    el.querySelectorAll('[data-lancar]').forEach(b => { b.onclick = () => lancar(b); });
    if (aba === 'dsf') {
      const c = $('vdCpf');
      if (c) c.addEventListener('input', () => { c.value = maskCpf(c.value); });
      const b = el.querySelector('[data-dsf]');
      if (b) b.onclick = () => lancarDsf(b);
    }
  }

  // ---------- depois de lançar ----------
  function atualizaTelas() {
    if (typeof Fila !== 'undefined' && Fila.carregar) Fila.carregar();
    if (App.atual() === 'dia' && typeof Dia !== 'undefined' && Dia.recarregar) Dia.recarregar();
    if (App.atual() === 'atendimentos' && typeof AtendHist !== 'undefined' && AtendHist.buscar) AtendHist.buscar();
  }

  /** Trava de 90 s no botão (o clique duplo já criou linha repetida no sistema antigo). */
  function comTrava(b, fn) {
    if (trava && Date.now() - trava < 90000) {
      App.aviso('Aguarde: ainda lançando o anterior.', 'err');
      return;
    }
    trava = Date.now();
    const txt = b ? b.innerHTML : '';
    if (b) { b.disabled = true; b.innerHTML = '<span class="spin"></span>Lançando…'; }
    fn().finally(() => {
      trava = 0;
      if (b && b.isConnected) { b.disabled = false; b.innerHTML = txt; }
    });
  }

  // ---------- lançar as visitas ----------
  function lancar(b) {
    // O modelo já está atualizado (input/change). Linha sem nada é ignorada, como no antigo.
    const l = linhas
      .filter(v => String(v.nome || v.cpf || v.descricao || '').trim())
      .map(v => ({
        nome: String(v.nome || '').trim(),
        cpf: soDigitos(v.cpf),
        tipo: v.tipo,
        cadastro: v.tipo === 'ADM' ? v.cadastro : '',
        propao: !!v.propao,
        descricao: String(v.descricao || '').trim()
      }));

    if (!l.length) return App.aviso('Preencha ao menos uma visita.', 'err');
    for (let i = 0; i < l.length; i++) {
      if (!l[i].nome) return App.aviso('Linha ' + (i + 1) + ': digite o nome da pessoa.', 'err');
      if (l[i].cpf && l[i].cpf.length !== 11) {
        return App.aviso('Linha ' + (i + 1) + ': o CPF deve ter 11 números (ou fique em branco).', 'err');
      }
      if (l[i].cadastro && !l[i].cpf) {
        return App.aviso('Linha ' + (i + 1) + ': o cadastro precisa do CPF da pessoa.', 'err');
      }
    }

    comTrava(b, async () => {
      const r = await App.tarefa(() => BD.rpc('visitas_lancar', { p_visitas: l }));
      if (!r) return;
      fechar();
      App.aviso(r.mensagem || 'Visita lançada.', 'ok');
      atualizaTelas();
    });
  }

  // ---------- lançar o DSF direto ----------
  function lancarDsf(b) {
    const nome = (($('vdNome') || {}).value || '').trim();
    const cpf = soDigitos(($('vdCpf') || {}).value);
    if (!nome) return App.aviso('Digite o nome da pessoa.', 'err');
    if (cpf && cpf.length !== 11) return App.aviso('O CPF deve ter 11 números (ou fique em branco).', 'err');

    comTrava(b, async () => {
      const r = await App.tarefa(() => BD.rpc('dsf_direto', {
        p_nome: nome,
        p_cpf: cpf,
        p_tipo: ($('vdTipo') || {}).value || 'CESTA',
        p_situacao: ($('vdSit') || {}).value || '',
        p_descricao: ($('vdDesc') || {}).value || ''
      }));
      if (!r) return;
      fechar();
      App.aviso(r.mensagem || 'DSF lançado.', 'ok');
      atualizaTelas();
    });
  }

  return { abrirLancar };
})();
