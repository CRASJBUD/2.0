/* =====================================================================================
   atendimentos-hist.js — PARTE 5b: a tela "Atendimentos" (Histórico → Atendimentos).
   É o rHist do sistema antigo (Index.html antigo, rHist ~1140), com a mesma cara e o mesmo
   fluxo: a leitura do REGISTRO DE ATENDIMENTOS, mais recentes primeiro, com busca por
   nome/CPF, data e a caixa "Só as minhas visitas" (para corrigir nome, CPF, cadastro ou
   descrição). No alto, o botão "＋ Lançar visita" (a janela do visitas.js).
   O que mudou e por quê:
     • o antigo lia as últimas 3000 linhas da planilha; aqui o banco lê por período (até 62
       dias) e devolve no máximo 300 (regra do GUIA: nunca abrir a lista inteira de pessoas);
     • o Adm pode filtrar por servidor (no antigo, "Só as visitas" já mostrava as de todos);
     • a correção é a MESMA linha do REGISTRO: o banco manda a chave velha para o ajudante
       (ver a explicação no sql/16).
   ===================================================================================== */
const AtendHist = (() => {
  const e = App.esc;
  const $ = id => document.getElementById(id);
  const soDigitos = v => String(v || '').replace(/\D/g, '');

  function maskCpf(v) {
    const d = soDigitos(v).slice(0, 11);
    return d.length > 9 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{1,2})/, '$1.$2.$3-$4')
      : d.length > 6 ? d.replace(/(\d{3})(\d{3})(\d{1,3})/, '$1.$2.$3')
        : d.length > 3 ? d.replace(/(\d{3})(\d{1,3})/, '$1.$2') : d;
  }
  function diaBr(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? m[3] + '/' + m[2] + '/' + m[1] : String(iso || '');
  }
  function horaDe(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
  }
  function adm() {
    const u = App.ctx().usuario || {};
    return u.nivel === 'ADM' || u.nivel === 'MASTER';
  }

  let el = null;
  let itens = [];   // o resultado da última busca (para os botões)

  // ---------- abrir a tela ----------
  function abrir(elemento) {
    el = elemento;
    itens = [];
    const euAdm = adm();
    el.innerHTML =
      '<div class="card">' +
        '<div class="row" style="align-items:center">' +
          '<h2 style="margin:0;flex:1">Atendimentos</h2>' +
          (typeof Visitas !== 'undefined' ? '<button type="button" class="ok sm" id="ahNova">＋ Lançar visita</button>' : '') +
        '</div>' +
        '<p class="sub">Leitura do REGISTRO DE ATENDIMENTOS (mais recentes primeiro).</p>' +
        '<div class="g3">' +
          '<div><label for="ahq">Nome ou CPF</label><input id="ahq" placeholder="mín. 3 letras ou números"></div>' +
          '<div><label for="ahDe">De</label><input id="ahDe" type="date"></div>' +
          '<div><label for="ahAte">Até</label><input id="ahAte" type="date"></div>' +
        '</div>' +
        '<div class="row filtroL">' +
          '<label class="ck" style="margin:0"><input type="checkbox" id="ahVis"> ' +
            (euAdm ? 'Só as visitas (todas, você é Adm)' : 'Só as minhas visitas') +
            ' — para corrigir nome, CPF, cadastro ou descrição</label>' +
          (euAdm ? '<span style="flex:1"></span><input id="ahS" placeholder="Servidor (vazio = todos)" style="max-width:240px">' : '') +
          '<button type="button" id="ahBusca">Buscar</button>' +
        '</div>' +
      '</div>' +
      '<div id="ahr"></div>';

    if ($('ahNova')) $('ahNova').onclick = () => Visitas.abrirLancar();
    $('ahBusca').onclick = () => busca($('ahBusca'));
    ['ahq', 'ahS'].forEach(k => {
      const x = $(k);
      if (x) x.addEventListener('keydown', ev => { if (ev.key === 'Enter') $('ahBusca').click(); });
    });
    ['ahDe', 'ahAte'].forEach(k => { const x = $(k); if (x) x.onchange = () => busca($('ahBusca')); });
    $('ahVis').onchange = () => busca($('ahBusca'));

    busca();   // abre já com os últimos
  }

  // ---------- buscar ----------
  async function busca(b) {
    if (!el || !$('ahr')) return;
    const q = (($('ahq') || {}).value || '').trim();
    const r = await App.tarefa(() => BD.rpc('historico_atendimentos', {
      p_de: (($('ahDe') || {}).value || null),
      p_ate: (($('ahAte') || {}).value || null),
      p_busca: q,
      p_so_minhas_visitas: !!($('ahVis') || {}).checked,
      p_limite: 300,
      p_servidor: (($('ahS') || {}).value || '')
    }));
    if (!r) return;
    itens = r.itens || [];
    const caixa = $('ahr');
    if (!caixa) return;
    caixa.innerHTML = '<div class="card">' +
      (itens.length ? itens.map(itemHtml).join('') : '<p class="sub">Nada encontrado.</p>') +
      (r.truncado ? '<p class="sub">Mostrando os ' + itens.length + ' mais recentes. Estreite as datas para ver o resto.</p>' : '') +
      '</div>';
    caixa.querySelectorAll('[data-corrigir]').forEach(x => {
      x.onclick = () => corrigir(itens[Number(x.dataset.corrigir)]);
    });
  }

  function itemHtml(x, i) {
    const vis = x.origem === 'VISITA';
    const dsf = x.origem === 'DSF';
    const dem = x.demandas || [];
    return '<div class="cd" style="padding:14px">' +
      '<div class="row"><b style="flex:1">' + e(x.nome) + '</b>' +
        '<small>' + e(diaBr(x.dia)) + ' · ' + e(horaDe(x.inicio)) + '</small></div>' +
      '<div class="chips">' +
        '<span class="tg' + (x.tipo === 'PSICO' ? ' psi' : '') + '">' + (x.tipo === 'PSICO' ? 'Psicossocial' : 'Administrativo') + '</span>' +
        (vis ? '<span class="tg az">Visita</span>' : dsf ? '<span class="tg az">DSF</span>' : '') +
        '<span class="tg">' + e(x.cpf ? maskCpf(x.cpf) : 'sem CPF') + '</span>' +
        (x.servidor ? '<span class="tg">' + e(x.servidor) + '</span>' : '') +
      '</div>' +
      '<div class="sub">' + (dem.length ? e(dem.join(', ')) : 'sem demandas registradas') + '</div>' +
      (x.descricao ? '<div class="sub" style="white-space:pre-wrap">' + e(x.descricao) + '</div>' : '') +
      (x.pode_corrigir
        ? '<div class="acs"><button type="button" class="sec sm" data-corrigir="' + i + '">✏️ Corrigir</button></div>'
        : '') +
      '</div>';
  }

  // ---------- corrigir uma visita ----------
  function corrigir(x) {
    if (!x) return;
    const dem = x.demandas || [];
    const cad = dem.indexOf('CADASTRO NOVO') >= 0 ? 'CADASTRO NOVO'
      : dem.indexOf('ATUALIZAÇÃO DE CADASTRO') >= 0 ? 'ATUALIZAÇÃO DE CADASTRO' : '';
    const pp = dem.indexOf('PRO-PÃO') >= 0;
    const ad = x.tipo === 'ADM';

    const j = App.janela(
      '<h2>Corrigir visita</h2>' +
      '<p class="sub">' + (x.tipo === 'PSICO' ? 'Visita domiciliar' : 'Entrevista domiciliar') +
        ' de ' + e(diaBr(x.dia)) + (x.servidor ? ' · lançada por ' + e(x.servidor) : '') +
        '. O tipo não muda; a estatística continua igual.</p>' +
      '<div class="g2">' +
        '<div><label for="vcN">Nome *</label><input id="vcN" value="' + e(x.nome) + '"></div>' +
        '<div><label for="vcC">CPF</label><input id="vcC" inputmode="numeric" maxlength="14" value="' + e(x.cpf ? maskCpf(x.cpf) : '') + '"></div>' +
        (ad
          ? '<div><label for="vcK">Cadastro</label><select id="vcK"><option value="">—</option>' +
              ['CADASTRO NOVO', 'ATUALIZAÇÃO DE CADASTRO']
                .map(c => '<option' + (cad === c ? ' selected' : '') + '>' + c + '</option>').join('') +
            '</select></div>'
          : '') +
        '<div><label for="vcP">' + (ad ? 'Pró-Pão' : 'Demanda') + '</label>' +
          '<select id="vcP"><option value="">—</option><option value="1"' + (pp ? ' selected' : '') + '>PRÓ-PÃO</option></select></div>' +
      '</div>' +
      '<label for="vcD">Descrição (opcional)</label><textarea id="vcD" rows="3" maxlength="1500">' + e(x.descricao || '') + '</textarea>' +
      '<div class="acs"><button type="button" class="ok" data-ok>Gravar</button>' +
        '<button type="button" class="sec" data-n>Cancelar</button></div>',
      true);

    const c = j.el.querySelector('#vcC');
    c.addEventListener('input', () => { c.value = maskCpf(c.value); });
    j.el.querySelector('[data-n]').onclick = j.fechar;
    j.el.querySelector('[data-ok]').onclick = async () => {
      const nome = j.el.querySelector('#vcN').value.trim();
      if (!nome) return App.aviso('Digite o nome da pessoa.', 'err');
      const cpf = soDigitos(c.value);
      if (cpf && cpf.length !== 11) return App.aviso('O CPF deve ter 11 números (ou fique em branco).', 'err');
      const k = j.el.querySelector('#vcK');
      const r = await App.tarefa(() => BD.rpc('visita_corrigir', {
        p_atendimento: x.id,
        p_nome: nome,
        p_cpf: cpf,
        p_cadastro: k ? k.value : '',
        p_propao: j.el.querySelector('#vcP').value === '1',
        p_descricao: j.el.querySelector('#vcD').value
      }));
      if (!r) return;
      j.fechar();
      App.aviso(r.mensagem || 'Visita corrigida.', 'ok');
      busca();
      if (typeof Fila !== 'undefined' && Fila.carregar) Fila.carregar();
    };
  }

  // menu: false = fora da barra de abas; abre pela gaveta → Histórico → Atendimentos.
  App.registrar({ id: 'atendimentos', titulo: 'Atendimentos', pode: () => true, abrir: abrir, menu: false });
  return { abrir, buscar: () => busca() };
})();
