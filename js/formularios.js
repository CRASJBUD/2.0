/* =====================================================================================
   formularios.js — PARTE 3c: a tela de preencher formulário, o PDF na tela e o rascunho.
   Nesta parte entram só o FORMULÁRIO DE CONSULTA e a CONSULTA UNIPESSOAL (os outros são a
   3d; o histórico é a 3e).

   De onde veio: o motor é uma cópia do Index.html do sistema atual (campos, layout,
   DATAPREV, PDF.js), com o "fio" novo:
     • os dados vêm de BD.rpc('formulario_dados') e o PDF de BD.ajudante('formGerar');
     • a janela é a do App (uma só, larga e "fixa": não fecha clicando fora nem com Esc);
     • o rascunho vai para o banco (tabela rascunhos, parte 3c), não para o navegador.

   Por que a janela não fecha fácil: o formulário é longo. Fechar sem querer (Esc, clique
   fora) perderia o que a pessoa digitou. Quem fecha é o ✕ ou o Cancelar, e antes o
   rascunho é salvo.

   O PDF não fica guardado: a tela mostra (PDF.js, porque o Chrome bloqueia o leitor dentro
   da janela do Apps Script), imprime pelas imagens e, quando fecha, some. "Ver de novo"
   pede outra vez ao ajudante pelo id do formulário.
   ===================================================================================== */
const Form = (() => {
  const e = App.esc;
  const $ = (sel, raiz) => (raiz || J.el || document).querySelector(sel);
  const cpfDig = v => String(v || '').replace(/\D/g, '');
  const T = v => String(v == null ? '' : v).trim();
  const nrm = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ').trim().toUpperCase();

  // A janela aberta e o formulário dela.
  const J = { el: null, fechar: null };
  let P = null;

  // ---------- máscaras (as mesmas do atendimento; aqui não dá para chamar de lá) ----------
  function soDigitos(s) { return String(s || '').replace(/\D/g, ''); }
  function maskCpf(v) { const d = soDigitos(v).slice(0, 11); return d.length > 9 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{1,2})/, '$1.$2.$3-$4') : d.length > 6 ? d.replace(/(\d{3})(\d{3})(\d{1,3})/, '$1.$2.$3') : d.length > 3 ? d.replace(/(\d{3})(\d{1,3})/, '$1.$2') : d; }
  function maskTel(v) { const d = soDigitos(v).slice(0, 11); return d.length > 10 ? d.replace(/(\d{2})(\d{5})(\d{1,4})/, '($1) $2-$3') : d.length > 6 ? d.replace(/(\d{2})(\d{4})(\d{1,4})/, '($1) $2-$3') : d.length > 2 ? d.replace(/(\d{2})(\d{1,5})/, '($1) $2') : d; }
  function maskData(v) { const d = soDigitos(v).slice(0, 8); return d.length > 4 ? d.replace(/(\d{2})(\d{2})(\d{1,4})/, '$1/$2/$3') : d.length > 2 ? d.replace(/(\d{2})(\d{1,2})/, '$1/$2') : d; }
  // dinheiro: "1621" → "16,21"; valor guardado ("250.0", "R$ 1.170,00") volta formatado
  function maskRS(v) { const d = String(v || '').replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 11), n = d.padStart(3, '0'); return n.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + n.slice(-2); }
  function psiRenda(v) { let b = String(v || '0').replace(/[^0-9.,]/g, ''); if (b.includes(',')) b = b.replace(/\./g, '').replace(',', '.'); const x = parseFloat(b); return isNaN(x) ? 0 : x; }
  function rsFmt(v, zero) { if (v == null || !String(v).trim()) return zero ? '0,00' : ''; return psiRenda(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function debounce(fn, ms) {
    let t = null;
    const f = function () { const a = arguments; clearTimeout(t); t = setTimeout(() => { t = null; fn.apply(null, a); }, ms); };
    f.cancelar = () => { clearTimeout(t); t = null; };
    return f;
  }

  // =====================================================================================
  // CAMPOS (cópia do sistema atual)
  // =====================================================================================
  const PSI_UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO', 'Estrangeiro'];
  const PSI_L = {
    estcivil: ['Solteiro(a)', 'Casado(a)', 'União Estável', 'Divorciado(a)', 'Viúvo(a)', 'Não Informado'], sexo: ['FEMININO', 'MASCULINO'],
    parent: ['RF', 'Filho(a)', 'Cônjuge/Companheiro(a)', 'Pai/Mãe', 'Irmão(a)', 'Avô/Avó', 'Neto(a)', 'Tio(a)', 'Sobrinho(a)', 'Enteado(a)', 'Não Parente'],
    ocup: ['Carteira Assinada', 'Autônomo', 'Aposentado', 'BPC/LOAS', 'Pensionista', 'Servidor Público', 'Militar', 'Desempregado', 'Estudante', 'Do Lar', 'De Colo'],
    esc: ['Nunca Frequentou', 'Primário', 'Fundamental Incompleto', 'Fundamental', 'Médio Incompleto', 'Médio Completo', 'Superior Incompleto', 'Superior/Especialização'],
    hab: ['Permanente', 'Improvisada', 'Zona Rural Permanente', 'Zona Rural Improvisada'], sit: ['Própria', 'Alugada', 'Financiada', 'Cedida', 'Invasão', 'Ocupação'],
    ben: ['Bolsa Família', 'BPC/LOAS', 'Tarifa Social CEMIG', 'Tarifa Social DMAE', 'Auxílio Gás', 'Pró-Pão']
  };
  /* catálogo de campos: [rótulo, tipo, opções]  tipo: t (texto) cpf tel dt (data) num sel par (pares valor/rótulo) area chk rs */
  const PSI_C = {
    'p.nome': ['Nome', 't'], 'p.cpf': ['CPF', 'cpf'], 'p.nasc': ['Data de nascimento', 'dt'], 'p.mae': ['Nome da mãe', 't'], 'p.pai': ['Nome do pai', 't'], 'p.nacionalidade': ['Nacionalidade', 't'],
    'p.estcivil': ['Estado civil', 'sel', PSI_L.estcivil], 'p.natural': ['Naturalidade', 't'], 'p.uf': ['UF', 'sel', PSI_UFS], 'p.profissao': ['Profissão', 't'], 'p.rg': ['Doc. identidade (RG)', 't'], 'p.rgorgao': ['Órgão emissor', 't'],
    'p.rguf': ['SSP/UF', 'sel', PSI_UFS], 'p.tel': ['Telefone', 'tel'], 'p.email': ['E-mail', 't'], 'p.rua': ['Endereço (rua / av.)', 't'], 'p.num': ['Nº', 't'], 'p.comp': ['Complemento', 't'], 'p.bairro': ['Bairro', 't'], 'p.cep': ['CEP', 't'],
    'p.cidade': ['Cidade', 't'], 'p.nis': ['NIS', 't'], 'p.codfam': ['Código familiar', 't'],
    'f.outro': ['Outro (qual)', 't'], 'f.situacao': ['Situação cadastral', 'par', [['CNO', 'Cadastro novo'], ['RDO', 'Recadastro']]], 'f.dataUlt': ['Data da últ. atualização', 'dt'], 'f.rendaUlt': ['Renda per capita da últ. atualização', 'rs'],
    'f.rendaAtual': ['RENDA PER CAPITA ATUAL (R$)', 'rs'], 'f.c1mun': ['Consulta 01: benefício é do município', 't'],
    'f.c1sit': ['Situação SIBEC', 'par', [['', ''], ['PAG', 'Em pagamento'], ['LIB', 'Liberado'], ['CON', 'Concedido'], ['NAO', 'Não possui benefício'], ['VJ', 'Benef. V. Jovem'], ['NAC', 'Não acessível a este município'], ['ENC', 'Encerrado'], ['BLO', 'Bloqueado'], ['CAN', 'Cancelado'], ['SUS', 'Suspenso']]],
    'f.c1valor': ['Valor R$', 'rs'], 'f.c1data': ['Data', 'dt'], 'f.c1motivo': ['Comentário (motivo do encerramento / bloqueio / cancelamento / suspensão)', 't'], 'f.obs': ['', 'area'],
    'f.codfam': ['Código domiciliar / familiar', 't']
  };
  for (let k = 2; k <= 6; k++) {
    PSI_C['f.m' + k + 'nome'] = ['Morador ' + k + ' · nome', 't'];
    PSI_C['f.m' + k + 'nasc'] = ['Nascimento', 'dt'];
    PSI_C['f.m' + k + 'par'] = ['Parentesco', 't'];
    PSI_C['f.m' + k + 'cpf'] = ['CPF', 'cpf'];
  }

  const PSI_DEF = {
    CONSULTA: { t: 'Formulário de Consulta', lay: 'CONSULTA' },
    UNICONS: { t: 'Consulta Unipessoal (consulta + termos)', lay: 'UNICONS' }
  };

  /* layout de cada formulário, na ordem do papel: ['t',título] ['r',[[campo,peso],…]] ['b',bloco] ['n',nota] */
  const R = (...c) => ['r', c.map(x => Array.isArray(x) ? x : [x, 1])];
  const PSI_LAY = {
    /* Consulta Unipessoal: a mesma consulta + a tabela de moradores do Termo de Declaração */
    UNICONS: P => PSI_LAY.CONSULTA(P).concat([
      ['t', 'Termo de declaração · outros moradores (a linha 1 é o responsável)'],
      ['n', 'Na Averiguação vêm os membros da planilha; dá para corrigir ou completar. Unipessoal (mora sozinho): deixe vazio.'],
      ...[2, 3, 4, 5, 6].map(k => R(['f.m' + k + 'nome', 3], ['f.m' + k + 'nasc', 1.2], ['f.m' + k + 'par', 1.2], ['f.m' + k + 'cpf', 1.4]))
    ]),
    CONSULTA: P => [
      ['t', 'CAMPO 1 · preenchido pelo atendente ou assistente social'],
      ['b', 'prog'], P.f.prog && P.f.prog.OTT ? R('f.outro') : null, /* "Outro (qual)" só aparece com Outro marcado */
      R(['p.tel', 1], ['p.nome', 3]), R('p.nasc', 'p.cpf'), R('p.mae'),
      R(['p.rua', 3], ['p.num', .8], ['p.comp', 1.4]), R(['p.bairro', 2], ['p.cep', 1]),
      ['t', 'Se o atendente ou assistente social possuir acesso ao sistema'],
      R('f.situacao'), P.f.situacao === 'CNO' ? R('p.codfam') : R('p.codfam', 'p.nis'),
      /* Consulta Unipessoal: sem renda atual (escrita à mão). Cadastro novo: sem NIS, sem data e sem renda da última atualização. */
      P.form === 'UNICONS' ? (P.f.situacao === 'CNO' ? null : R('f.dataUlt', 'f.rendaUlt')) : P.f.situacao === 'CNO' ? R('f.rendaAtual') : R('f.dataUlt', 'f.rendaUlt', 'f.rendaAtual'),
      ['t', 'CAMPO 2 · analista do sistema'],
      ['n', 'Assinatura do analista: <b>' + e(P.d.assinatura.texto) + '</b>'],
      R(['f.c1mun', 2], ['f.c1sit', 2]),
      /* situação SIBEC: pagamento/liberado/concedido → valor e data; encerrado/bloqueado/cancelado/suspenso → data e comentário */
      ['PAG', 'LIB', 'CON'].includes(P.f.c1sit) ? R(['f.c1valor', 1], ['f.c1data', 1])
        : ['ENC', 'BLO', 'CAN', 'SUS'].includes(P.f.c1sit) ? R(['f.c1data', 1], ['f.c1motivo', 3]) : null,
      ['t', 'CAMPO 4 · observações (ligadas à descrição do atendimento)'], R('f.obs')
    ].filter(Boolean)
  };

  const pv = (o, k) => k.split('.').reduce((a, x) => a == null ? a : a[x], o);

  /** Atributos de máscara do campo. Em vez de oninput inline (que precisa de função global),
   *  o formulário usa data-mask e um ouvinte só na janela. */
  function psiMask(t) {
    return t === 'cpf' ? 'inputmode="numeric" maxlength="14" data-mask="cpf" data-pula="1"'
      : t === 'tel' ? 'inputmode="tel" maxlength="15" data-mask="tel" data-pula="1"'
        : t === 'dt' ? 'inputmode="numeric" maxlength="10" data-mask="dt" data-pula="1" placeholder="dd/mm/aaaa"'
          : t === 'num' ? 'inputmode="decimal"' : '';
  }

  function psiCampo(k) {
    const c = PSI_C[k] || [k, 't'];
    const src = { p: P.p, f: P.f, c: P.comp }[k.split('.')[0]];
    const v = pv(src, k.split('.').slice(1).join('.'));
    const redraw = ['f.tipo', 'f.ident', 'f.rSexo', 'f.c1sit', 'f.realiz', 'f.nMot', 'f.situacao', 'f.nvEndOp'].indexOf(k) >= 0 ? ' data-redraw="1"' : '';
    let h;
    if (c[1] === 'sel') {
      const l = c[2];
      h = '<select data-b="' + k + '"' + redraw + '><option value="">—</option>' +
        (v && !l.includes(v) ? [v].concat(l) : l).map(x => '<option ' + (x === v ? 'selected' : '') + '>' + e(x) + '</option>').join('') + '</select>';
    } else if (c[1] === 'par') {
      h = '<select data-b="' + k + '"' + redraw + '>' + c[2].map(x =>
        '<option value="' + e(x[0]) + '" ' + (String(v == null ? '' : v) === x[0] ? 'selected' : '') + '>' + e(x[1]) + '</option>').join('') + '</select>';
    } else if (c[1] === 'area') {
      h = '<textarea data-b="' + k + '" rows="' + (k === 'f.parecer' ? 6 : 3) + '">' + e(v || '') + '</textarea>';
    } else if (c[1] === 'chk') {
      return '<label class="ck" style="margin-top:26px"><input type="checkbox" data-b="' + k + '" ' + (v ? 'checked' : '') + '>' + e(c[0]) + '</label>';
    } else if (c[1] === 'rs') {
      h = '<input data-b="' + k + '" value="' + e(rsFmt(v, k !== 'f.c1valor')) + '" inputmode="numeric" data-mask="rs">';
    } else {
      h = '<input data-b="' + k + '" value="' + e(v == null ? '' : v) + '" ' + psiMask(c[1]) + '>';
    }
    return (c[0] ? '<label>' + e(c[0]) + '</label>' : '') + h;
  }

  function psiLinha(cs) {
    const t = cs.reduce((s, c) => s + c[1], 0);
    return '<table class="ftab"><tr>' + cs.map(c =>
      '<td style="width:' + (c[1] / t * 100).toFixed(1) + '%">' + psiCampo(c[0]) + '</td>').join('') + '</tr></table>';
  }

  /* programas do cabeçalho do Formulário de Consulta (a mesma ordem do papel) */
  const PSI_PROG = [['BSF', 'Bolsa Família'], ['CMG', 'CEMIG'], ['OXG', 'Oxigenoterapia'], ['CCP', 'Concurso Público'], ['IDJ', 'ID Jovem'], ['INC', 'INCRA'], ['DIN', 'Desconto INSS'], ['HAB', 'Habitação'], ['BB', 'BPC/LOAS – Requerimento'], ['BBB', 'BPC/LOAS – Beneficiário'], ['CVG', 'Carteirinha Viagem'], ['OTT', 'Outro']];

  /**
   * A linha "Formulário de consulta: …" no fim da descrição do atendimento. Gerar de novo
   * substitui a linha (não repete). Devolve a descrição nova (ou a mesma, se nada marcado).
   */
  function consultaNaDesc(desc, f) {
    const pr = (f && f.prog) || {};
    const l = PSI_PROG.filter(x => pr[x[0]]).map(x =>
      x[0] === 'OTT' && T(f.outro) ? 'Outro: ' + T(f.outro) : x[1]);
    if (!l.length) return desc;
    const ds = String(desc || '').split('\n').filter(x => x.indexOf('Formulário de consulta: ') !== 0);
    while (ds.length && !ds[ds.length - 1].trim()) ds.pop();
    ds.push('Formulário de consulta: ' + l.join(', ') + '.');
    return ds.join('\n');
  }

  /** Só o bloco 'prog' é usado nesta parte (os blocos de composição/moradia/DSF são a 3d). */
  function psiBloco(b) {
    if (b === 'prog') {
      return '<div>' + PSI_PROG.map(x =>
        '<label class="ck"><input type="checkbox" data-b="f.prog.' + x[0] + '"' +
        (pv(P.f, 'prog.' + x[0]) ? ' checked' : '') + (x[0] === 'OTT' ? ' data-redraw="1"' : '') + '>' +
        e(x[1]) + '</label>').join('') + '</div>';
    }
    return '';
  }

  // =====================================================================================
  // DATAPREV (cópia do sistema atual, só a parte que a Consulta usa)
  // =====================================================================================
  /* Lê o texto colado (copiado da tela do DATAPREV): código familiar, NIS, CPF, nome,
     nascimento, mãe e naturalidade/UF. */
  function dpLer(txt) {
    const t = String(txt || '').replace(/\r/g, ''), o = {}, m = (re, i) => { const x = re.exec(t); return x ? x[i || 1].trim() : '' };
    o.codfam = m(/(\d{9}-\d{2})/); o.nis = m(/NIS:\s*(\d{11})/i); o.cpf = m(/CPF:\s*(\d{3}\.?\d{3}\.?\d{3}-?\d{2})/i); o.nasc = m(/(\d{2}\/\d{2}\/\d{4})/);
    o.mae = m(/([A-ZÀ-Ý][A-ZÀ-Ý' ]+?)\s*\(\s*m[ãa]e\s*\)/i);
    const cid = /([A-ZÀ-Ý][A-ZÀ-Ý' ]+?)\s*\/\s*([A-Z]{2})\s*$/im.exec(t);
    if (cid) { o.natural = cid[1].trim(); o.uf = cid[2]; }
    /* nome: a 1ª linha (ou trecho entre tabs ou 2+ espaços) só de letras maiúsculas depois
       do CPF, que não seja a mãe nem a cidade */
    const depois = o.cpf ? t.slice(t.indexOf(o.cpf) + o.cpf.length) : t;
    o.nome = (depois.split(/[\n\t]+|\s{2,}/).map(x => x.trim()).find(x =>
      /^[A-ZÀ-Ý][A-ZÀ-Ý' ]{4,}$/.test(x) && !/\(m[ãa]e\)/i.test(x) && !(cid && x.indexOf(cid[1].trim()) === 0)) || '');
    /* mãe sem o "(mãe)": é o 1º nome em maiúsculas depois da data de nascimento / "(NN anos)" */
    if (!o.mae && o.nasc) {
      const ps = t.slice(t.indexOf(o.nasc) + o.nasc.length).split(/[\n\t]+|\s{2,}/).map(x => x.trim()).filter(Boolean);
      o.mae = ps.find(x => /^[A-ZÀ-Ý][A-ZÀ-Ý' ]{4,}$/.test(x) && x !== o.nome && !/\//.test(x) && !(cid && x.indexOf(cid[1].trim()) === 0)) || '';
    }
    if (o.cpf) o.cpf = maskCpf(o.cpf.replace(/\D/g, ''));
    return o;
  }

  /** Reconhece o quadro "Dados da família" (endereço, contato, renda, data de atualização). */
  function dpEhFam(t) { return /Estado cadastral|Data de inclus[ãa]o|Renda per capita|Cadastro v[áa]lido/i.test(t); }

  function dpFam(txt) {
    const t = String(txt || '').replace(/\r/g, ''), g = re => { const x = re.exec(t); return x ? x[1].trim() : '' }, o = {};
    o.codfam = g(/C[óo]digo familiar\s*(\d{9}-\d{2})/i);
    const tel = g(/Contato\s*(\(?\d{2}\)?\s*9?\d{4}-?\d{4})/i); if (tel) o.tel = maskTel(tel.replace(/\D/g, ''));
    o.rendaUlt = g(/Renda per capita\s*R\$\s*([\d.]+,\d{2})/i);
    o.dataUlt = g(/Data de atualiza[çc][ãa]o\s*(\d{2}\/\d{2}\/\d{4})/i);
    const mu = /Munic[íi]pio\/UF\s*([A-ZÀ-Ý' ]+?)\s*\/\s*([A-Z]{2})/i.exec(t); if (mu) { o.natural = mu[1].trim(); o.uf = mu[2]; }
    const en = /Endere[çc]o\s*([\s\S]*?)\n\s*Contato/i.exec(t);
    if (en) {
      let end = en[1];
      const cep = /CEP:?\s*(\d{2}\.?\d{3}-?\d{3})/i.exec(end);
      if (cep) { const d = cep[1].replace(/\D/g, ''); o.cep = d.slice(0, 5) + '-' + d.slice(5); }
      end = end.replace(/[,\s-]*CEP:?\s*[\d.\-]+/i, '');
      const ls = end.split('\n').map(x => x.trim()).filter(Boolean);
      let rua = '';
      /* duas linhas: "RUA X, 212 CASA 02" + "BAIRRO - CEP"; uma linha: "BAIRRO - RUA X 160 CS1, CEP …" */
      if (ls.length >= 2) { rua = ls[0]; o.bairro = ls.slice(1).join(' ').replace(/\s*-\s*$/, '').trim(); }
      else {
        const s = ls[0] || '', k = s.indexOf(' - ');
        if (k > 0) { o.bairro = s.slice(0, k).trim(); rua = s.slice(k + 3).trim(); } else rua = s.trim();
      }
      rua = rua.replace(/,\s*$/, '');
      let m;
      if (rua.indexOf(',') > 0) {
        const k = rua.indexOf(',');
        o.rua = rua.slice(0, k).trim();
        const r = rua.slice(k + 1).trim();
        m = /^(\d+[A-Z]?|S\/?N)\b\s*(.*)$/i.exec(r);
        if (m) { o.num = m[1]; o.comp = m[2].trim(); } else o.comp = r;
      } else if ((m = /^(.+?)\s+(\d+[A-Z]?|S\/N)(?:\s+(.*))?$/i.exec(rua))) {
        o.rua = m[1].trim(); o.num = m[2]; o.comp = (m[3] || '').trim();
      } else o.rua = rua;
    }
    Object.keys(o).forEach(k => { if (!o[k]) delete o[k]; });
    return o;
  }

  function dpAbre() {
    if (!J.el) return;
    const bx = $('#dpBox'); if (!bx) return;
    bx.classList.remove('hide');
    $('#dpQual').textContent = 'Cole a linha da pessoa ou os Dados da família. Pode colar um e depois o outro.';
    const t = $('#dpTxt');
    t.value = ''; $('#dpRes').textContent = ''; t.focus();
    /* se o navegador deixar, já lê a área de transferência; senão, é Ctrl+V na caixa */
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        navigator.clipboard.readText().then(x => { if (x && x.trim() && !t.value) { t.value = x; psiDataprev(); } }).catch(() => { });
      }
    } catch (e) { }
  }

  /** Um botão só: reconhece a linha da pessoa ou o quadro "Dados da família" e completa o que achar. */
  function psiDataprev() {
    if (!P || !J.el) return;
    const txt = $('#dpTxt').value;
    if (dpEhFam(txt)) return psiDataprevFam(txt);
    psiColeta();
    const o = dpLer(txt), ach = [];
    /* a cidade do fim da linha é o município do CADASTRO (do benefício) */
    if (o.natural) { P.f.c1mun = o.natural + (o.uf ? '-' + o.uf : ''); ach.push('município do benefício'); }
    [['nome', 'nome'], ['cpf', 'CPF'], ['nis', 'NIS'], ['nasc', 'nascimento'], ['mae', 'mãe'], ['codfam', 'código familiar']].forEach(([k, r]) => {
      if (o[k]) { P.p[k] = o[k]; ach.push(r); }
    });
    if (o.codfam) P.f.codfam = o.codfam;
    if (!ach.length) { $('#dpRes').textContent = 'Não reconheci nada no texto colado.'; return; }
    psiDesenha();
    App.aviso('DATAPREV: ' + ach.join(', ') + ' preenchido(s). Confira antes de gerar.', 'ok');
  }

  /** Quadro "Dados da família": endereço, contato, renda per capita, data e código familiar. */
  function psiDataprevFam(txt) {
    if (!P || !J.el) return;
    psiColeta();
    const o = dpFam(txt), ach = [], vz = v => !String(v == null ? '' : v).trim() || String(v) === '0,00';
    const pe = (obj, k, v, r) => { if (!v) return; obj[k] = v; if (r && ach.indexOf(r) < 0) ach.push(r); };
    pe(P.p, 'codfam', o.codfam, 'código familiar');
    if (o.codfam) P.f.codfam = o.codfam;
    pe(P.p, 'tel', o.tel, 'contato');
    ['rua', 'num', 'comp', 'bairro', 'cep'].forEach(k => pe(P.p, k, o[k], 'endereço'));

    const uc = P.form === 'UNICONS';
    /* CADASTRO NOVO: a renda do quadro já é a renda per capita ATUAL.
       RECADASTRO: a data e a renda da última atualização só entram se estão vazias.
       Consulta Unipessoal: a renda atual fica em branco (é escrita à mão no papel). */
    if (P.f.situacao === 'CNO') {
      if (o.rendaUlt && !uc) { P.f.rendaAtual = o.rendaUlt; ach.push('renda per capita atual'); }
    } else if (o.dataUlt && o.dataUlt === new Date().toLocaleDateString('pt-BR')) {
      if (o.rendaUlt && !uc) { P.f.rendaAtual = o.rendaUlt; ach.push('renda per capita atual (cadastro atualizado hoje)'); }
    } else {
      if (o.dataUlt && vz(P.f.dataUlt)) { P.f.dataUlt = o.dataUlt; ach.push('data da últ. atualização'); }
      if (o.rendaUlt && vz(P.f.rendaUlt)) { P.f.rendaUlt = o.rendaUlt; ach.push('renda per capita da últ. atualização'); }
    }
    if (o.natural && (vz(P.f.c1mun) || P.f.c1mun === 'Uberlândia-MG')) {
      P.f.c1mun = o.natural + (o.uf ? '-' + o.uf : '');
      ach.push('município do benefício');
    }

    if (!ach.length) { $('#dpRes').textContent = 'Nada novo para completar (ou não reconheci o texto).'; return; }
    psiDesenha();
    App.aviso('DATAPREV (dados da família): ' + ach.join(', ') + ' preenchido(s). Confira antes de gerar.', 'ok');
  }

  // =====================================================================================
  // Coleta do que está na tela
  // =====================================================================================
  function psiColeta() {
    if (!P || !J.el) return P;
    J.el.querySelectorAll('[data-b]').forEach(el => {
      const ks = el.dataset.b.split('.');
      const raiz = { p: P.p, f: P.f, c: P.comp }[ks[0]];
      if (!raiz) return;
      let t = raiz;
      for (let j = 1; j < ks.length - 1; j++) {
        const k = ks[j], nx = ks[j + 1];
        if (t[k] == null) t[k] = /^\d+$/.test(nx) ? [] : {};
        t = t[k];
      }
      t[ks[ks.length - 1]] = el.type === 'checkbox' ? el.checked : el.value;
    });
    return P;
  }

  /** (a composição familiar — e o "psiTotais"/"psiCrit" dela — é a parte 3d; a Consulta não usa) */

  // =====================================================================================
  // Rascunho (no banco)
  // =====================================================================================
  const rascPendente = debounce(salvarRascunho, 4000);

  async function salvarRascunho() {
    const P0 = P;
    if (!P0) return;
    psiColeta();
    const snap = JSON.stringify({ p: P0.p, f: P0.f });
    if (snap === P0.salvoJson) return;
    try {
      await BD.rpc('rascunho_salvar', {
        p_chave: P0.chave,
        p_form: P0.form,
        p_cpf: cpfDig(P0.p.cpf),
        p_nome: P0.p.nome || '',
        p_dados: { p: P0.p, f: P0.f }
      });
      P0.salvoJson = snap;
    } catch (err) {
      // Não atrapalha quem está digitando: um aviso só no log, uma vez por janela.
      if (!P0.erroLogado) { P0.erroLogado = true; App.logErro('rascunho', err && err.message || err); }
    }
  }

  async function fecharComRascunho() {
    if (!P) { fecharJanela(); return; }
    if (gerandoAgora(P)) return; // gerando: fechar agora deixaria o PDF sem ter onde aparecer
    rascPendente.cancelar();
    await salvarRascunho();
    fecharJanela();
  }

  function fecharJanela() {
    rascPendente.cancelar();
    document.body.classList.remove('frmAb');
    const f = J.fechar;
    J.el = null; J.fechar = null; P = null;
    try { if (f) f(); } catch (e) { }
  }

  // =====================================================================================
  // Abrir
  // =====================================================================================
  async function abrir(o) {
    if (J.el) return App.aviso('Termine o formulário que está aberto.', 'err');
    const def = PSI_DEF[o.form];
    if (!def) return App.aviso('Formulário desconhecido.', 'err');

    const j = App.janela('<p class="sub"><span class="spin"></span>Carregando dados…</p>', true, true);
    J.el = j.el; J.fechar = j.fechar;
    document.body.classList.add('frmAb'); // a gaveta da fila fica por cima da janela (como hoje)
    ouve(J.el);

    let d;
    try {
      d = await BD.rpc('formulario_dados', { p_form: o.form, p_cpf: cpfDig(o.pessoa && o.pessoa.cpf) }) || {};
    } catch (err) {
      fecharJanela();
      return App.aviso(err && err.message || String(err), 'err');
    }

    // ---- pessoa: o que a base tem (dados + colunas) e, no fim, o que o atendimento sabe ----
    const pp = {};
    const dd = (d.pessoa && d.pessoa.dados) || {};
    Object.keys(dd).forEach(k => { if (T(dd[k])) pp[k] = dd[k]; });
    const pes = d.pessoa || {};
    const setv = (k, v) => { if (T(v)) pp[k] = v; };
    setv('nome', pes.nome); setv('cpf', pes.cpf); setv('nasc', pes.nascimento);
    setv('mae', pes.mae); setv('tel', pes.telefone); setv('bairro', pes.bairro); setv('nis', pes.nis);
    if (!T(pp.rua) && T(pes.endereco)) pp.rua = pes.endereco; // endereço da base antiga é a rua e o nº juntos
    const op = o.pessoa || {};
    Object.keys(op).forEach(k => { if (!T(pp[k])) setv(k, op[k]); });

    // ---- campos do último formulário do mesmo tipo (sem o que é do dia) ----
    const f = {};
    if (d.ultimo && d.ultimo.f) {
      Object.assign(f, d.ultimo.f);
      // Como hoje: a situação do SIBEC é a do dia (não repete). A renda atual só não repete na
      // Consulta Unipessoal (lá ela é escrita à mão no papel).
      ['decisao', 'parecer', 'cons', 'consRef', 'familiar', 'c1sit', 'c1valor', 'c1data', 'c1motivo']
        .concat(o.form === 'UNICONS' ? ['rendaAtual'] : []).forEach(k => delete f[k]);
    }

    if (o.form === 'CONSULTA') {
      f.situacao = o.demanda === 'CADASTRO NOVO' ? 'CNO' : 'RDO';
      f.prog = f.prog || {};
      // A Observação deste formulário e a Descrição do atendimento são a mesma coisa.
      f.obs = o.desc || '';
      if (!f.c1sit) f.c1sit = 'NAO'; // SIBEC "não possui"; sem escolha, o CAMPO 2 sai sem assinatura
      f.c1mun = f.c1mun || 'Uberlândia-MG';
    } else {
      // Consulta Unipessoal: completa o que a base não tem com o que já foi digitado no pedido.
      const x = o.extra || {};
      const pz = (k, v) => { if (!T(pp[k]) && T(v)) pp[k] = T(v); };
      pz('nome', x.nome); pz('cpf', x.cpf); pz('mae', x.mae); pz('nasc', x.nasc); pz('tel', x.tel);
      pz('rua', x.rua); pz('num', x.num); pz('comp', x.comp); pz('bairro', x.bairro);
      f.prog = f.prog || {};
      f.obs = f.obs || '';
      f.c1mun = f.c1mun || 'Uberlândia-MG';
      const at = T(x.atualizacao).toUpperCase();
      if (at === 'INCLUSAO') f.situacao = 'CNO';
      else if (at === 'ATUALIZACAO') f.situacao = 'RDO';
      const ms = Array.isArray(x.membros) ? x.membros : [];
      for (let j2 = 0; j2 < ms.length && j2 < 5; j2++) {
        const k = j2 + 2; // membro 0 da lista = morador 2 do termo
        f['m' + k + 'nome'] = T(ms[j2].nome);
        f['m' + k + 'nasc'] = T(ms[j2].nasc);
        f['m' + k + 'par'] = T(ms[j2].par);
        f['m' + k + 'cpf'] = T(ms[j2].cpf);
      }
    }

    P = { o: o, form: o.form, def: def, p: pp, f: f, d: d, comp: { membros: [] }, salvoId: null, salvoJson: null, erroLogado: false };
    P.chave = o.form + '|' + (cpfDig(pp.cpf).length === 11 ? cpfDig(pp.cpf) : nrm(pp.nome)) + '|' + (o.atendimento_id || '');

    // Desenha primeiro (se a pergunta do rascunho for fechada com Esc, o formulário já está
    // na tela e utilizável) e só então procura o rascunho dos últimos 3 dias.
    psiDesenha();

    const rc = await BD.rpc('rascunho_ler', { p_chave: P.chave }).catch(() => null);
    if (rc && rc.dados && P) {
      const continuar = await App.confirmar('Há um formulário em andamento salvo em ' + rc.em + '. Continuar de onde parou?', 'Continuar');
      if (!P) return;
      if (continuar) {
        if (rc.dados.p) P.p = Object.assign({}, rc.dados.p);
        if (rc.dados.f) P.f = Object.assign({}, rc.dados.f);
        // A Observação da Consulta e a Descrição são a mesma coisa: se o rascunho tem
        // observação, ela volta para a descrição do atendimento (sem apagar a descrição
        // quando o rascunho não tinha nenhuma).
        if (P.form === 'CONSULTA' && P.o.aoDescricao) {
          const ob = T(P.f.obs);
          if (ob) P.o.aoDescricao(ob);
          else P.f.obs = T(P.o.desc);
        }
        P.salvoJson = JSON.stringify({ p: P.p, f: P.f });
        psiDesenha();
      } else {
        BD.rpc('rascunho_apagar', { p_chave: P.chave }).catch(() => { });
      }
    }
  }

  // =====================================================================================
  // Desenhar
  // =====================================================================================
  function psiDesenha() {
    if (!P || !J.el) return;
    const D = P.def;
    const corpo = PSI_LAY[D.lay](P).map(it => it[0] === 't' ? '<div class="ftit">' + e(it[1]) + '</div>'
      : it[0] === 'n' ? '<p class="sub" style="margin:2px 0 8px">' + it[1] + '</p>'
        : it[0] === 'b' ? psiBloco(it[1]) : psiLinha(it[1])).join('');
    const fonte = P.d.pessoa
      ? 'Dados da base.'
      : 'Pessoa sem dados na base: o que você preencher fica guardado para a próxima vez.';

    J.el.innerHTML = '<span id="psiOn" hidden></span>' +
      '<div class="row"><h2 style="margin:0;flex:1">' + e(D.t) + '</h2>' +
      '<button type="button" class="sec sm" id="dpBt" title="Cole a linha da pessoa (código familiar, NIS, CPF, nome, nascimento, mãe, cidade) ou o quadro Dados da família (endereço, contato, renda, data de atualização). Pode colar um e depois o outro.">📋 Colar do DATAPREV</button>' +
      '<button type="button" class="ghost" id="fecharX" title="Fechar">✕</button></div>' +
      '<div id="dpBox" class="pr hide"><div class="sub" id="dpQual" style="margin-bottom:4px"></div>' +
      '<textarea id="dpTxt" rows="4" placeholder="Cole aqui (Ctrl+V) o texto do DATAPREV"></textarea>' +
      '<div class="row" style="margin-top:6px"><button type="button" class="ok sm" id="dpPreencher">Preencher</button><small class="sub" id="dpRes"></small></div></div>' +
      '<p class="sub">' + e(fonte) + (P.d.ultimo && !P.edit ? ' Campos do último formulário (' + e(P.d.ultimo.em) + ') já preenchidos.' : '') + '</p>' +
      corpo +
      '<div class="acs"><button type="button" class="ok" id="bGerar">' +
      (P.salvoId ? '🖨 Tentar o PDF de novo' : '🖨 Gerar formulário') + '</button>' +
      '<button type="button" class="sec" id="bCanc">Cancelar</button></div>';

    $('#fecharX').onclick = fecharComRascunho;
    $('#bCanc').onclick = fecharComRascunho;
    $('#bGerar').onclick = P.salvoId ? tentarPdf : gerar;
    $('#dpBt').onclick = dpAbre;
    $('#dpPreencher').onclick = psiDataprev;
    $('#dpTxt').addEventListener('paste', () => setTimeout(psiDataprev, 0));

    // selects que mudam o resto do formulário (situação, SIBEC, "Outro"…)
    J.el.querySelectorAll('[data-redraw]').forEach(x => x.addEventListener('change', () => { psiColeta(); psiDesenha(); }));

    // Consulta aberta de dentro do atendimento: Observação ↔ Descrição (sempre ligadas)
    const ob = $('[data-b="f.obs"]');
    if (ob && P.form === 'CONSULTA') ob.addEventListener('input', () => { if (P) P.o.aoDescricao(ob.value); });
  }

  /** O ouvinte único da janela: máscaras, "pula campo" e o salvamento automático do rascunho. */
  function ouve(el) {
    el.addEventListener('input', ev => {
      const t = ev.target;
      if (t && t.dataset) {
        if (t.dataset.mask === 'cpf') t.value = maskCpf(t.value);
        else if (t.dataset.mask === 'tel') t.value = maskTel(t.value);
        else if (t.dataset.mask === 'dt') t.value = maskData(t.value);
        else if (t.dataset.mask === 'rs') t.value = maskRS(t.value);
        // campo de tamanho fixo completo → o cursor pula para o próximo (CPF, data, celular)
        if (t.dataset.pula) {
          const mx = +t.getAttribute('maxlength');
          if (mx && t.value.length >= mx) {
            const cs = [...el.querySelectorAll('input,select,textarea')]
              .filter(x => !x.disabled && x.type !== 'hidden' && x.offsetParent !== null);
            const i = cs.indexOf(t);
            if (i >= 0 && cs[i + 1]) setTimeout(() => { cs[i + 1].focus(); if (cs[i + 1].select && cs[i + 1].tagName === 'INPUT') cs[i + 1].select(); }, 0);
          }
        }
      }
      rascPendente();
    });
    el.addEventListener('change', () => rascPendente());
  }

  // =====================================================================================
  // Gerar
  // =====================================================================================
  /**
   * A trava do "Gerar". Ficou tão rápido que dava para clicar de novo antes de terminar e
   * criar vários formulários iguais. Enquanto gera:
   *   • o botão fica cinza, com a rodinha e "Gerando…"; Cancelar e ✕ também travam;
   *   • um segundo clique é ignorado (a marca fica no próprio P, ou seja, por formulário);
   *   • trava de tempo: se algo ficar preso (rede caiu sem resposta), solta sozinha em 90 s
   *     para a pessoa não ficar presa na janela.
   */
  const GERAR_TRAVA_MS = 90000;
  function travaGerar(P0, sim) {
    if (sim) {
      P0.gerando = Date.now();
      clearTimeout(P0.gerandoT);
      P0.gerandoT = setTimeout(() => travaGerar(P0, false), GERAR_TRAVA_MS);
    } else {
      P0.gerando = 0;
      clearTimeout(P0.gerandoT);
    }
    if (P0 !== P || !J.el) return; // a janela já fechou (deu certo): nada para desenhar
    const b = $('#bGerar');
    if (b) {
      if (sim) b.dataset.txt = b.textContent;
      b.disabled = !!sim;
      b.innerHTML = sim ? '<span class="spin"></span>Gerando… (aguarde)' : App.esc(b.dataset.txt || b.textContent);
    }
    ['#bCanc', '#fecharX'].forEach(s => { const x = $(s); if (x) x.disabled = !!sim; });
  }
  // Ainda está gerando? (a trava de tempo também conta: depois de 90 s, libera)
  const gerandoAgora = P0 => !!(P0 && P0.gerando && Date.now() - P0.gerando < GERAR_TRAVA_MS);

  async function gerar() {
    if (!P || gerandoAgora(P)) return;
    psiColeta();
    if (T(P.p.nome).length < 2) return App.aviso('Informe o nome.', 'err');
    const P0 = P;
    travaGerar(P0, true);
    const dados = {
      form: P0.form,
      pessoa: P0.p,
      f: P0.f,
      atendimento_id: P0.o.atendimento_id || null,
      demanda: P0.o.demanda || null
    };

    App.ocupado(true);
    try {
      let r1;
      try {
        r1 = await BD.rpc('formulario_salvar', { p: dados });
      } catch (err) {
        return App.aviso('Não consegui salvar o formulário: ' + (err && err.message || err), 'err');
      }
      P0.salvoId = r1 && r1.id;
      if (!P0.salvoId) return App.aviso('O formulário não foi gravado. Tente de novo.', 'err');
      await geraSoPdf(P0);
    } finally {
      App.ocupado(false);
      travaGerar(P0, false);
    }
  }

  async function tentarPdf() {
    if (!P || !P.salvoId || gerandoAgora(P)) return;
    const P0 = P;
    travaGerar(P0, true);
    App.ocupado(true);
    try { await geraSoPdf(P0); } finally { App.ocupado(false); travaGerar(P0, false); }
  }

  async function geraSoPdf(P0) {
    let r2;
    try {
      r2 = await BD.ajudante('formGerar', { id: P0.salvoId });
    } catch (err) {
      // O formulário JÁ está salvo: mostra o aviso e deixa repetir só o PDF (mesmo id).
      const b = J.el && $('#bGerar');
      // dataset.txt = o texto que a trava devolve ao botão quando soltar.
      if (b) { b.textContent = b.dataset.txt = '🖨 Tentar o PDF de novo'; b.onclick = tentarPdf; }
      return App.aviso('O formulário ficou salvo, mas o PDF não saiu: ' + (err && err.message || err), 'err');
    }

    // Deu certo: o rascunho não serve mais.
    rascPendente.cancelar();
    try { await BD.rpc('rascunho_apagar', { p_chave: P0.chave }); } catch (e) { }

    const res = { id: P0.salvoId, p: P0.p, f: P0.f, form: P0.form, nomeArq: r2.nomeArq || '', titulo: P0.def.t };
    const o = P0.o, titulo = P0.def.t;
    fecharJanela();
    try { o.aoGerar(res); } catch (err) { App.logErro('formulario:aoGerar', err && err.message || err); }
    mostrarPdf(r2, titulo);
    if (r2 && r2.aviso) App.aviso(r2.aviso, 'ok');
  }

  // =====================================================================================
  // PDF na tela (PDF.js) — igual ao sistema atual
  // =====================================================================================
  let verUrl = null, verImgs = null, pdfjsP = null;

  function u8Pdf(b64) {
    const bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
    return u8;
  }

  function pdfjsCarrega() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfjsP) return pdfjsP;
    const B = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
    return pdfjsP = new Promise((ok, erro) => {
      const s = document.createElement('script');
      s.src = B + 'pdf.min.js';
      s.onload = () => {
        if (!window.pdfjsLib) return erro(new Error('sem pdfjsLib'));
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = B + 'pdf.worker.min.js';
        ok(window.pdfjsLib);
      };
      s.onerror = () => { pdfjsP = null; erro(new Error('PDF.js não carregou')); };
      document.head.appendChild(s);
    });
  }

  /**
   * Mostra o formulário gerado numa janela nova (o PDF volta em base64 do ajudante).
   * O Chrome bloqueia o leitor de PDF dentro da página do Apps Script, por isso o PDF é
   * desenhado página por página com o PDF.js; a impressão imprime essas imagens.
   */
  function mostrarPdf(r, titulo) {
    if (!r || !r.pdf64) return App.aviso('O PDF não veio. Tente de novo.', 'err');
    if (verUrl) { try { URL.revokeObjectURL(verUrl); } catch (e) { } verUrl = null; }
    verImgs = null;

    const j = App.janela('', true);
    const u8 = u8Pdf(r.pdf64);
    verUrl = URL.createObjectURL(new Blob([u8], { type: 'application/pdf' }));
    const nome = String(r.nomeArq || titulo || 'formulario');

    j.el.innerHTML = '<div class="row verTopo"><h2 style="margin:0;flex:1">✔ ' + e(titulo || 'Formulário') + ' pronto</h2>' +
      '<button type="button" class="ok" id="vImp">🖨 Imprimir</button>' +
      '<a class="btnL" href="' + e(verUrl) + '" download="' + e(nome + '.pdf') + '">⬇ Baixar</a>' +
      '<button type="button" class="sec" id="vFechar">Fechar e seguir</button></div>' +
      '<iframe id="verF" title="Formulário" style="width:100%;height:72vh;border:1px solid var(--bd,#e3e6ec);border-radius:12px;margin-top:10px;background:#fff"></iframe>';

    j.el.querySelector('#vFechar').onclick = j.fechar;
    j.el.querySelector('#vImp').onclick = () => psiImprimeVer(j);
    psiPdfDesenha(j.el.querySelector('#verF'), u8, verUrl);
  }

  async function psiPdfDesenha(f, u8, src) {
    const box = document.createElement('div');
    box.id = 'verF'; box.className = 'pdfV';
    box.innerHTML = '<p class="sub" style="color:#fff"><span class="spin"></span>Abrindo o PDF…</p>';
    f.replaceWith(box);
    try {
      const lib = await pdfjsCarrega(), imgs = [];
      box.innerHTML = '';
      const doc = await lib.getDocument({ data: u8 }).promise;
      for (let n = 1; n <= doc.numPages; n++) {
        const pg = await doc.getPage(n), vp = pg.getViewport({ scale: 2 }), cv = document.createElement('canvas');
        cv.width = vp.width; cv.height = vp.height;
        await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
        if (!document.body.contains(box)) return; // fechou a janela no meio
        imgs.push(cv.toDataURL('image/png'));
        box.appendChild(cv);
      }
      verImgs = imgs;
    } catch (err) {
      // plano B: o leitor do próprio navegador (no Chrome, use Baixar)
      if (!document.body.contains(box)) return;
      const fr = document.createElement('iframe');
      fr.id = 'verF'; fr.title = 'Formulário';
      fr.style.cssText = 'width:100%;height:72vh;border:1px solid var(--bd,#e3e6ec);border-radius:12px;margin-top:10px;background:#fff';
      fr.src = src;
      box.replaceWith(fr);
    }
  }

  /** imprimir: PDF desenhado = imprime as imagens das páginas num quadro escondido */
  function psiImprimeVer(j) {
    if (verImgs) {
      let fr = document.getElementById('verPrint');
      if (fr) fr.remove();
      fr = document.createElement('iframe');
      fr.id = 'verPrint';
      fr.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-9999px';
      fr.onload = () => {
        try { fr.contentWindow.focus(); fr.contentWindow.print(); }
        catch (e) { App.aviso('Não consegui abrir a impressão: use o botão Baixar.', 'err'); }
      };
      fr.srcdoc = '<!doctype html><html><head><style>@page{size:A4;margin:0}html,body{margin:0}img{display:block;width:100%;page-break-after:always;break-after:page}img:last-child{page-break-after:auto;break-after:auto}</style></head><body>' +
        verImgs.map(u => '<img src="' + u + '">').join('') + '</body></html>';
      document.body.appendChild(fr);
      return;
    }
    const f = j.el.querySelector('#verF');
    if (!f || f.tagName !== 'IFRAME') return App.aviso('O PDF ainda está abrindo. Espere um instante.', 'err');
    try { f.contentWindow.focus(); f.contentWindow.print(); }
    catch (e) { if (verUrl) window.open(verUrl, '_blank'); else App.aviso('Não consegui abrir a impressão: use o botão Baixar.', 'err'); }
  }

  // =====================================================================================
  return {
    abrir: abrir,
    mostrarPdf: mostrarPdf,
    aberto: () => !!P,
    consultaNaDesc: consultaNaDesc
  };
})();
