/* =====================================================================================
   configuracoes.js — tela de Configurações (só Adm), com 4 partes:
     • Classificações (status da fila)   • Demandas   • Ajustes (tabela config)   • Log (só leitura, com "só erros")
   Grava direto nas tabelas: as regras do banco só deixam o Adm gravar as listas; os AJUSTES
   agora pedem também a função "Configurações do sistema" (CONFIG) — quem não tem lê, mas não
   edita (e o banco recusa de qualquer jeito).
   Para tirar um item de uso, desmarque "ativa" (não apague): o nome pode estar em atendimentos antigos.
   ATENÇÃO ao trocar NOMES: têm que ser iguais às listas suspensas da planilha REGISTRO (a cópia escreve o nome lá).
   ===================================================================================== */
const Configuracoes = (() => {
  const e = App.esc;
  let el = null, parte = 'class', dados = [];

  const TIPO_OPS = [['ADM', 'ADM (administrativo)'], ['PSICO', 'PSICO (psicossocial)']];
  const DESTINOS = [['', '— nenhum —'], ['CERT', 'CERT: linha nova em CERTIDÕES'], ['UNI', 'UNI: pedido na UNIPESSOAL'],
    ['CESTA', 'CESTA: DSF cesta básica'], ['FRALDA', 'FRALDA: DSF fralda'], ['ENTREGA_CERT', 'ENTREGA_CERT: registra entrega de certidão']];

  // Ajustes que NÃO aparecem na tela. Os do histórico antigo servem só para a importação,
  // que roda uma vez pelo editor do ajudante (ajImportarHistoricoAntigo). Depois de
  // importado, não há o que mexer: escondidos, a tela fica mais limpa. Se um dia precisar,
  // eles continuam no banco (Supabase → Table Editor → config).
  const CFG_OCULTAS = ['ID_LEGADO', 'ABA_LEGADO', 'LEGADO_COL_CPF', 'LEGADO_PRIMEIRA'];

  // Cada parte: nome do botão, explicação de uma linha, tabela, ordem, como mostrar a linha
  // e os campos da janela. Os nomes falam do que a pessoa vê no dia a dia (revisão 05/12:
  // "Classificações" e "Log" confundiam).
  const PARTES = {
    class: {
      rot: 'Status da fila', novoRot: '+ Novo status',
      desc: 'As opções da triagem: em que fila a pessoa entra (Adm ou Psico), quem tem prioridade e o que vai sempre para o fim.',
      tabela: 'classificacoes', ordem: 'ordem',
      linha: x => '<b>' + e(x.nome) + '</b><small>' + (x.tipo ? e(x.tipo) : 'status final') + ' · ordem ' + e(x.ordem) + '</small><div>' +
        (x.prioridade ? '<span class="tg am">prioridade</span>' : '') + (x.no_fim ? '<span class="tg">sempre no fim</span>' : '') +
        (x.espera ? '' : '<span class="tg vd">final</span>') + (x.ativa ? '' : '<span class="tg vm">desativada</span>') + '</div>',
      campos: [
        { k: 'nome', rot: 'Nome', larg: 2, dica: 'Igual ao da lista da planilha (coluna G do CONTROLE).' },
        { k: 'tipo', rot: 'Tipo', tipo: 'sel', ops: [['', '— (status final)']].concat(TIPO_OPS) },
        { k: 'ordem', rot: 'Ordem na lista', tipo: 'num' },
        { k: 'cor', rot: 'Cor do selo (vazio = automática)' },
        { k: 'prioridade', rot: 'Prioridade (60+, 80+, gestante, PCD, autista)', tipo: 'cb' },
        { k: 'espera', rot: 'Fica na fila (desmarcado = status final)', tipo: 'cb' },
        { k: 'no_fim', rot: 'Sempre no fim da fila (reunião)', tipo: 'cb' },
        { k: 'ativa', rot: 'Ativa', tipo: 'cb' }
      ],
      novo: { tipo: 'ADM', ordem: 500, espera: true, ativa: true }
    },
    dem: {
      rot: 'Demandas', novoRot: '+ Nova demanda',
      desc: 'O que pode ser escolhido no atendimento e o nome que vai para o REGISTRO da planilha.',
      tabela: 'demandas', ordem: 'ordem',
      linha: x => '<b>' + e(x.nome) + '</b><small>' + e(x.tipo) + ' · ordem ' + e(x.ordem) + (x.formulario ? ' · formulário ' + e(x.formulario) : '') +
        (x.destino ? ' · destino ' + e(x.destino) : '') + '</small><div>' +
        (x.so_tecnico ? '<span class="tg ro">só técnico</span>' : '') + (x.so_observacao ? '<span class="tg">só observação</span>' : '') +
        (x.conta_reuniao ? '<span class="tg az">conta reunião</span>' : '') + (x.automatica ? '<span class="tg">automática</span>' : '') +
        (x.ativa ? '' : '<span class="tg vm">desativada</span>') + '</div>',
      campos: [
        { k: 'nome', rot: 'Nome', larg: 2, dica: 'Igual ao da lista da planilha REGISTRO (colunas G..J).' },
        { k: 'tipo', rot: 'Tipo', tipo: 'sel', ops: TIPO_OPS },
        { k: 'ordem', rot: 'Ordem na lista', tipo: 'num' },
        { k: 'formulario', rot: 'Formulário (código do modelo)', dica: 'Ex.: CONSULTA, DMAE, CERT. Vazio = sem formulário.' },
        { k: 'destino', rot: 'Destino', tipo: 'sel', ops: DESTINOS },
        { k: 'nome_registro', rot: 'Nome gravado no REGISTRO (se diferente)', dica: 'Ex.: SOLICITAÇÃO BPC grava ORIENTAÇÕES BPC.' },
        { k: 'texto_descricao', rot: 'Texto acrescentado na descrição', dica: 'Para os relatórios acharem.' },
        { k: 'so_tecnico', rot: 'Só técnico escolhe (PSICOSSOCIAL/GERAL)', tipo: 'cb' },
        { k: 'so_observacao', rot: 'Só observação (não ocupa os 4 campos)', tipo: 'cb' },
        { k: 'marca_unipessoal', rot: 'Marca ATUALIZADO na Unipessoal', tipo: 'cb' },
        { k: 'conta_reuniao', rot: 'Conta como Reunião na estatística', tipo: 'cb' },
        { k: 'automatica', rot: 'Automática (o sistema põe; não aparece para escolher)', tipo: 'cb' },
        { k: 'ativa', rot: 'Ativa', tipo: 'cb' }
      ],
      novo: { tipo: 'ADM', ordem: 500, ativa: true }
    },
    cfg: {
      rot: 'Planilhas e modelos',
      desc: 'Onde o sistema grava, quais modelos de formulário usa e alguns números da fila. Clique num grupo para abrir. Para trocar uma planilha ou modelo, cole o link do Google.',
      tabela: 'config', ordem: 'grupo',
      linha: x => cfgLinha(x)
    },
    // Log: só leitura. Mostra as últimas 200 linhas (o que cada um fez + os erros ERRO_TELA, ERRO_AJUDANTE, ERRO_COPIA…).
    log: { rot: 'Registro de ações', desc: 'O que cada pessoa fez no sistema e os erros, do mais novo para o mais antigo. Só leitura.' }
  };
  let soErros = false;
  const abertos = {};   // grupos de ajustes abertos (nome do grupo → true)

  function eu() { return (App.ctx() && App.ctx().usuario) || {}; }
  /** Pode mudar os ajustes? Adm E com a função "Configurações do sistema" (o banco confere de novo). */
  function temCfg() { return !!(eu().adm && (eu().funcoes || []).indexOf('CONFIG') >= 0); }

  function abrir(elemento) {
    el = elemento;
    el.innerHTML = App.cfgFaixa('config') + '<div class="card"><div class="row"><h2 class="cresce" style="margin:0">Ajustes do sistema</h2>' +
      '<button type="button" id="cNovo">+ Novo</button></div>' +
      '<div class="subnav" style="margin-top:12px">' + Object.keys(PARTES).map(k => '<button type="button" data-p="' + k + '">' + PARTES[k].rot + '</button>').join('') + '</div>' +
      '<p class="sub" id="cDesc" style="margin:0 0 10px"></p>' +
      '<div id="cLista"><p class="mut">Carregando…</p></div></div>';
    el.querySelectorAll('[data-p]').forEach(b => { b.onclick = () => { parte = b.dataset.p; carregar(); }; });
    el.querySelector('#cNovo').onclick = () => editar(null);
    App.cfgLiga(el);
    carregar();
  }

  async function carregar() {
    if (!el) return;
    const p = PARTES[parte];
    el.querySelectorAll('[data-p]').forEach(b => b.classList.toggle('on', b.dataset.p === parte));
    // Ajustes novos entram pelo SQL (cada chave é usada por algum código), então não há "+ Novo" ali.
    el.querySelector('#cNovo').classList.toggle('hide', parte === 'cfg' || parte === 'log');
    el.querySelector('#cNovo').textContent = p.novoRot || '+ Novo';
    el.querySelector('#cDesc').textContent = p.desc || '';
    if (parte === 'log') return carregarLog();
    const r = await App.tarefa(async () => {
      let q = BD.cli.from(p.tabela).select('*');
      q = parte === 'cfg' ? q.order('grupo').order('chave') : q.order(p.ordem).order('nome');
      const { data, error } = await q;
      if (error) throw BD.traduz(error);
      return data;
    });
    if (!r) return;
    dados = parte === 'cfg' ? r.filter(x => CFG_OCULTAS.indexOf(x.chave) < 0) : r;

    // Ajustes: um grupo fechado por assunto (Planilhas, Modelos, Fila…), com a contagem do que
    // está preenchido no título. Abrir só o grupo que interessa deixa a tela curta. Quem não
    // tem a função CONFIG vê a lista sem o botão Editar.
    if (parte === 'cfg') {
      const pode = temCfg();
      const aviso = pode ? '' : '<p class="sub" style="margin:8px 0">Para mudar os ajustes é preciso a função Configurações do sistema.</p>';
      const grupos = [];
      dados.forEach((x, i) => {
        let g = grupos[grupos.length - 1];
        if (!g || g.nome !== x.grupo) { g = { nome: x.grupo, itens: [] }; grupos.push(g); }
        g.itens.push(i);
      });
      const corpo = grupos.map(g => {
        // Só os de ID/modelo/aba têm "preenchido ou não"; os outros (números, textos) sempre têm valor.
        const contaveis = g.itens.filter(i => cfgTipo(dados[i].chave) !== 'outro');
        const cheios = contaveis.filter(i => cfgTexto(dados[i].valor)).length;
        const resumo = contaveis.length ? cheios + ' de ' + contaveis.length + ' preenchidos' : g.itens.length + ' ajuste' + (g.itens.length > 1 ? 's' : '');
        return '<details class="alD cfgG"' + (abertos[g.nome] ? ' open' : '') + ' data-g="' + e(g.nome) + '">' +
          '<summary><b>' + e(g.nome) + '</b> <span class="sub">· ' + e(resumo) + '</span></summary>' +
          g.itens.map(i => '<div class="lin"><div class="txt">' + PARTES.cfg.linha(dados[i]) + '</div>' +
            (pode ? '<button type="button" class="sec sm" data-i="' + i + '">Editar</button>' : '') + '</div>').join('') +
          '</details>';
      }).join('');
      el.querySelector('#cLista').innerHTML = aviso + (dados.length ? corpo : '<p class="mut">Nada aqui ainda.</p>');
      // Lembra quais grupos estão abertos (ao salvar, a lista é redesenhada).
      el.querySelectorAll('#cLista details[data-g]').forEach(d => {
        d.addEventListener('toggle', () => { abertos[d.dataset.g] = d.open; });
      });
      if (pode) el.querySelectorAll('#cLista [data-i]').forEach(b => { b.onclick = () => editar(dados[Number(b.dataset.i)]); });
      return;
    }

    el.querySelector('#cLista').innerHTML = dados.length ? dados.map((x, i) =>
      '<div class="lin' + (x.ativa === false ? ' apagado' : '') + '"><div class="txt">' + p.linha(x) + '</div>' +
      '<button type="button" class="sec sm" data-i="' + i + '">Editar</button></div>').join('') : '<p class="mut">Nada aqui ainda.</p>';
    el.querySelectorAll('#cLista [data-i]').forEach(b => { b.onclick = () => editar(dados[Number(b.dataset.i)]); });
  }

  // Log (só leitura). "Só erros" = ações que começam com ERRO_ (tela, ajudante, cópia para a planilha).
  // Por que só 200: o log cresce todo dia; para ver mais antigo, o Adm consulta no Supabase (Table Editor → log).
  async function carregarLog() {
    const r = await App.tarefa(async () => {
      let q = BD.cli.from('log').select('em, login, acao, alvo, detalhe').order('em', { ascending: false }).limit(200);
      if (soErros) q = q.like('acao', 'ERRO%');
      const { data, error } = await q;
      if (error) throw BD.traduz(error);
      return data;
    });
    if (!r || parte !== 'log') return;
    const quando = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleString('pt-BR'); };
    el.querySelector('#cLista').innerHTML =
      '<div class="row" style="margin:8px 0"><label class="cb"><input type="checkbox" id="cErros"' + (soErros ? ' checked' : '') + '> Só erros</label>' +
      '<span class="cresce"></span><button type="button" class="sec sm" id="cAtual">↻ Atualizar</button></div>' +
      (r.length ? r.map(x => '<div class="lin"><div class="txt"><b>' + e(x.acao) + '</b>' +
        (/^ERRO/.test(x.acao) ? ' <span class="tg vm">erro</span>' : '') +
        '<small>' + e(quando(x.em)) + ' · ' + e(x.login || '—') + (x.alvo ? ' · ' + e(x.alvo) : '') + '</small>' +
        (x.detalhe ? '<div class="dica" style="white-space:pre-wrap;word-break:break-word">' + e(x.detalhe) + '</div>' : '') +
        '</div></div>').join('') : '<p class="mut">' + (soErros ? 'Nenhum erro registrado.' : 'Log vazio.') + '</p>');
    el.querySelector('#cErros').onchange = ev => { soErros = ev.target.checked; carregarLog(); };
    el.querySelector('#cAtual').onclick = carregarLog;
  }

  // =====================================================================================
  // Ajustes que são ID/link (modelos, planilhas, pasta) ou nome de aba
  // =====================================================================================
  /** doc = modelo do Docs · planilha = ID de planilha · pasta = pasta do Drive · aba · curto · outro. */
  function cfgTipo(k) {
    if (/^MODELO_/.test(k)) return 'doc';
    if (/^ID_/.test(k)) return 'planilha';
    if (k === 'PASTA_TEMP') return 'pasta';
    if (/^ABA_/.test(k)) return 'aba';
    // Coluna do CPF e primeira linha do histórico antigo: texto curto, pode ficar vazio (usa o padrão).
    if (k === 'LEGADO_COL_CPF' || k === 'LEGADO_PRIMEIRA') return 'curto';
    return 'outro';
  }
  function cfgTexto(v) {
    if (v == null) return '';
    if (typeof v === 'string') return v;
    return JSON.stringify(v);
  }
  /** Do link (…/d/ID ou …/folders/ID) ou do próprio ID, devolve só o ID; texto inválido = ''. */
  function cfgId(v) {
    const t = String(v == null ? '' : v).trim();
    if (!t) return '';
    const m = /\/d\/([A-Za-z0-9_-]+)/.exec(t) || /\/folders\/([A-Za-z0-9_-]+)/.exec(t);
    if (m) return m[1];
    return /^[A-Za-z0-9_-]+$/.test(t) ? t : '';
  }
  function cfgUrl(k, id) {
    const t = cfgTipo(k);
    return t === 'doc' ? 'https://docs.google.com/document/d/' + id
      : t === 'pasta' ? 'https://drive.google.com/drive/folders/' + id
        : 'https://docs.google.com/spreadsheets/d/' + id;
  }

  /**
   * O rótulo guardado no banco junta o nome e o que acontece quando está vazio
   * ("Aba do CONTROLE. Vazio = CONTROLE."). Na tela eles ficam separados: o nome em cima e,
   * só quando o ajuste está vazio, "vazio: usa CONTROLE".
   */
  function cfgRotulo(x) {
    const r = String(x.rotulo || x.chave);
    const m = /^(.*?)\.?\s*Vazio\s*=\s*(.*?)\.?\s*$/i.exec(r);
    let nome = m ? m[1] : r;
    // "ID da planilha principal" → "Planilha principal": o "ID" é detalhe técnico.
    nome = nome.replace(/^ID d[aoe]s?\s+(\S)/i, (s, l) => l.toUpperCase());
    return { nome: nome, vazio: m ? m[2] : '' };
  }

  function cfgLinha(x) {
    const t = cfgTipo(x.chave);
    const val = cfgTexto(x.valor);
    const rot = cfgRotulo(x);
    let estado;
    if (t === 'outro') {
      // Números e textos: mostra o valor. Uma lista (ex.: critérios de renda) só diz quantos itens tem.
      estado = Array.isArray(x.valor) ? '<span class="tg az">lista com ' + x.valor.length + ' itens</span>'
        : (x.valor && typeof x.valor === 'object') ? '<span class="tg az">vários valores</span>'
          : '<span class="tg az">' + e(val) + '</span>';
    } else if (!val) {
      // Vazio não é erro: diz o que o sistema faz assim ("vazio → CONTROLE", "vazio → não consulta o SUAS").
      estado = '<span class="tg">vazio</span>' + (rot.vazio ? ' <small>→ ' + e(rot.vazio) + '</small>' : '');
    } else if (t === 'aba' || t === 'curto') {
      estado = '<span class="tg vd">✔ ' + e(val) + '</span>';   // o nome da aba / a coluna: dá para ler
    } else {
      estado = '<span class="tg vd">✔ preenchido</span>';      // ID do Google: não adianta mostrar
      if (/^[A-Za-z0-9_-]+$/.test(val)) {
        estado += ' <a class="abrir" href="' + e(cfgUrl(x.chave, val)) + '" target="_blank" rel="noopener">Abrir</a>';
      }
    }
    // A chave técnica (ex.: ID_PRINCIPAL) fica só na dica do mouse: serve para suporte.
    return '<b title="' + e(x.chave) + '">' + e(rot.nome) + '</b><div style="margin-top:2px">' + estado + '</div>';
  }

  // Campos da janela de um ajuste: o tipo do campo segue o tipo do valor guardado.
  function cfgCampos(x) {
    const t = cfgTipo(x.chave);
    const tipo = typeof x.valor === 'number' ? 'num' : typeof x.valor === 'boolean' ? 'cb'
      : (x.valor && typeof x.valor === 'object') ? 'json' : 'texto';
    const dica = t === 'doc' ? 'Cole o link do Google Docs (docs.google.com/document/d/… ou o link do Drive) ou só o ID.'
      : t === 'planilha' ? 'Cole o link da planilha (docs.google.com/spreadsheets/d/…) ou só o ID.'
        : t === 'pasta' ? 'Cole o link da pasta (drive.google.com/drive/folders/…) ou só o ID.'
          : t === 'aba' ? 'Nome exato da aba. Vazio = o padrão do sistema.'
            : t === 'curto' ? (x.chave === 'LEGADO_COL_CPF'
              ? 'Coluna do CPF na planilha (letra ou número). Vazio = C.'
              : 'Primeira linha de dados da planilha. Vazio = 2.')
              : 'Chave ' + x.chave + (x.publico ? ' · todos os usuários leem' : ' · só o Adm lê');
    return [{ k: 'valor', rot: cfgRotulo(x).nome, tipo: tipo, larg: 2, dica: dica }];
  }

  function editar(x) {
    const p = PARTES[parte], novo = !x;
    const cs = parte === 'cfg' ? cfgCampos(x) : p.campos;
    const v = novo ? Object.assign({}, p.novo) : Object.assign({}, x);
    const titulo = novo ? (p.novoRot || '+ Novo').replace(/^\+\s*/, '') : parte === 'cfg' ? cfgRotulo(x).nome : (x.nome || x.chave);
    const j = App.janela('<h2>' + e(titulo) + '</h2>' + App.formHtml(cs, v) +
      (parte !== 'cfg' && !novo ? '<div class="dica" style="margin-top:8px">Mudar o NOME não muda os atendimentos já gravados nem a lista da planilha.</div>' : '') +
      '<div class="row fim"><button type="button" class="sec" data-n>Cancelar</button><button type="button" data-s>Salvar</button></div>', true);
    j.el.querySelector('[data-n]').onclick = j.fechar;
    j.el.querySelector('[data-s]').onclick = async () => {
      let d;
      try { d = App.lerForm(j.el, cs); } catch (err) { return App.aviso(err.message, 'err'); }
      if (parte === 'cfg') {
        const t = cfgTipo(x.chave);
        if (t === 'outro') {
          if (d.valor === null || d.valor === '') return App.aviso('O ajuste não pode ficar vazio.', 'err');
        } else if (t === 'doc' || t === 'planilha' || t === 'pasta') {
          // Aceita o link inteiro e guarda só o ID. Texto que não é link nem ID: recusa.
          const raw = String(d.valor == null ? '' : d.valor).trim();
          if (raw) {
            const id = cfgId(raw);
            // Texto curto não é ID (o ajudante também ignora): evita gravar um erro de digitação.
            if (!id || id.length < (t === 'pasta' ? 10 : 20)) return App.aviso('Cole o link do Google (…/d/… ou …/folders/…) ou só o ID (letras, números, - e _).', 'err');
            d.valor = id;
          } else {
            d.valor = '';
          }
        }
        // As ABA_* e os IDs podem ficar vazios (voltam ao padrão/reserva); os outros não.
      } else {
        // Campos de texto vazios viram "nada" no banco (null), não texto vazio.
        Object.keys(d).forEach(k => { if (d[k] === '') d[k] = null; });
        if (!d.nome) return App.aviso('Preencha o nome.', 'err');
        d.nome = d.nome.toUpperCase();
        if (d.ordem === null) d.ordem = 0;
      }
      const ehPrincipal = parte === 'cfg' && x.chave === 'ID_PRINCIPAL';
      const ok = await App.tarefa(async () => {
        const t = BD.cli.from(p.tabela);
        let r;
        // .select() no fim: um update que a regra do banco recusou volta vazio; sem isto, a
        // tela diria "Salvo" mesmo sem ter gravado nada.
        if (novo) r = await t.insert(d).select('*');
        else if (parte === 'cfg') r = await t.update(d).eq('chave', x.chave).select('chave');
        else r = await t.update(d).eq('id', x.id).select('id');
        if (r.error) throw BD.traduz(/duplicate|unique/i.test(r.error.message) ? new Error('Já existe um item com esse nome.') : r.error);
        if (!r.data || !r.data.length) throw new Error('Não foi salvo. Confira a sua permissão para mudar os ajustes (função Configurações do sistema).');
        return true;
      }, ehPrincipal ? null : 'Salvo.');
      if (ok) {
        j.fechar();
        if (ehPrincipal) App.aviso('Ajuste salvo. Rode ajInstalarVolta no ajudante para a volta da planilha ouvir a planilha nova.', 'ok');
        carregar();
      }
    };
  }

  // menu: false = fora da barra de abas; abre pelo menu da conta → Configurações (como hoje).
  App.registrar({ id: 'config', titulo: 'Configurações', pode: u => u.adm, abrir: abrir, menu: false });
  return { carregar };
})();
