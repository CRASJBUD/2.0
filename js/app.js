/* =====================================================================================
   app.js — o "esqueleto" do sistema depois do login:
     • a barra de abas (cada tela se registra com App.registrar);
     • ferramentas comuns a todas as telas: aviso (toast), janela (modal), confirmar, formulário.
   Cada tela fica no seu arquivo (usuarios.js, configuracoes.js…) e só chama App.algumaCoisa().
   Por quê: no sistema antigo tudo morava num HTML gigante; aqui cada tela é pequena e independente.
   ===================================================================================== */
const App = (() => {
  const $ = id => document.getElementById(id);
  const vistas = [];   // { id, titulo, pode(usuario), abrir(elemento, ctx) }
  let ctx = null, atual = '';

  // ---------- telas ----------
  // A tela chama isto no próprio arquivo. "pode" decide se a aba aparece para o usuário (ex.: só Adm).
  // Lembrete: esconder a aba é só conforto; quem protege de verdade são as regras do banco.
  function registrar(v) { vistas.push(v); }

  function abrir(c) {
    ctx = c;
    desenhaNav();
    ir(atual && vistas.some(v => v.id === atual && v.pode(ctx.usuario)) ? atual : 'inicio');
  }

  function desenhaNav() {
    const minhas = vistas.filter(v => v.menu !== false && v.pode(ctx.usuario));
    $('nav').innerHTML = minhas.map(v => '<button type="button" data-v="' + v.id + '">' + esc(v.titulo) + '</button>').join('');
    $('nav').classList.toggle('hide', minhas.length < 2);
    $('nav').querySelectorAll('button').forEach(b => b.addEventListener('click', () => ir(b.dataset.v)));
  }

  // "dados" é um contexto extra que a tela pode receber (ex.: qual chegada triar).
  function ir(id, dados) {
    const v = vistas.find(x => x.id === id && x.pode(ctx.usuario));
    if (!v) return;
    atual = id;
    $('nav').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === id));
    const el = $('vista');
    el.innerHTML = '';
    v.abrir(el, ctx, dados);
  }

  // ---------- texto seguro ----------
  // Todo texto vindo do banco passa por aqui antes de ir para o HTML (evita que um nome com "<" quebre a tela).
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // ---------- aviso rápido embaixo da tela ----------
  let avisoT = null;
  function aviso(txt, tipo) {
    let el = $('aviso');
    if (!el) { el = document.createElement('div'); el.id = 'aviso'; document.body.appendChild(el); }
    el.className = 'aviso ' + (tipo || 'ok');
    el.textContent = txt;
    el.classList.remove('hide');
    clearTimeout(avisoT);
    avisoT = setTimeout(() => el.classList.add('hide'), tipo === 'err' ? 6000 : 3000);
  }

  // ---------- barra de carregando ----------
  let ocupados = 0;
  function ocupado(sim) {
    ocupados = Math.max(0, ocupados + (sim ? 1 : -1));
    $('carreg').classList.toggle('hide', ocupados === 0);
  }
  // Roda uma tarefa com a barra ligada e mostra o erro (já em português) se der errado. Devolve o resultado ou undefined.
  async function tarefa(fn, msgOk) {
    ocupado(true);
    try {
      const r = await fn();
      if (msgOk) aviso(msgOk, 'ok');
      return r;
    } catch (e) {
      aviso(e.message || String(e), 'err');
      return undefined;
    } finally {
      ocupado(false);
    }
  }

  // ---------- janela (modal) ----------
  // Devolve { el, fechar }. Fecha com Esc ou clicando fora. "lg" = janela larga.
  function janela(html, lg) {
    const fundo = document.createElement('div');
    fundo.className = 'modal';
    fundo.innerHTML = '<div class="mbox' + (lg ? ' lg' : '') + '" role="dialog">' + html + '</div>';
    document.body.appendChild(fundo);
    const fechar = () => { document.removeEventListener('keydown', tecla); fundo.remove(); };
    const tecla = ev => { if (ev.key === 'Escape') fechar(); };
    document.addEventListener('keydown', tecla);
    fundo.addEventListener('mousedown', ev => { if (ev.target === fundo) fechar(); });
    const primeiro = fundo.querySelector('input:not([disabled]),select:not([disabled]),textarea');
    if (primeiro) setTimeout(() => primeiro.focus(), 30);
    return { el: fundo.querySelector('.mbox'), fechar };
  }

  // Pergunta sim/não. Devolve uma Promise com true/false.
  function confirmar(pergunta, rotuloSim, perigo) {
    return new Promise(ok => {
      const j = janela('<p>' + esc(pergunta) + '</p><div class="row fim"><button type="button" class="sec" data-n>Cancelar</button>' +
        '<button type="button" class="' + (perigo ? 'dang' : '') + '" data-s>' + esc(rotuloSim || 'Confirmar') + '</button></div>');
      j.el.querySelector('[data-n]').onclick = () => { j.fechar(); ok(false); };
      j.el.querySelector('[data-s]').onclick = () => { j.fechar(); ok(true); };
    });
  }

  // ---------- formulário simples ----------
  // campos: [{ k, rot, tipo: 'texto'|'num'|'sel'|'cb'|'senha'|'area'|'json', ops: [[valor, rótulo]], dis, dica, larg: 2|3 }]
  // Devolve o HTML; para ler, use lerForm(elemento, campos).
  function formHtml(campos, v) {
    v = v || {};
    return '<div class="g2">' + campos.map(c => {
      const id = 'f_' + c.k, val = v[c.k], dis = c.dis ? ' disabled' : '';
      const dica = c.dica ? '<div class="dica">' + esc(c.dica) + '</div>' : '';
      const cls = c.larg === 2 ? ' class="s2"' : '';
      if (c.tipo === 'cb') {
        return '<div' + cls + '><label class="cb"><input type="checkbox" id="' + id + '"' + (val ? ' checked' : '') + dis + '> ' + esc(c.rot) + '</label>' + dica + '</div>';
      }
      let campo;
      if (c.tipo === 'sel') {
        campo = '<select id="' + id + '"' + dis + '>' + c.ops.map(o => '<option value="' + esc(o[0]) + '"' + (String(val === null || val === undefined ? '' : val) === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select>';
      } else if (c.tipo === 'area' || c.tipo === 'json') {
        const t = c.tipo === 'json' ? JSON.stringify(val === undefined ? null : val, null, 1) : (val || '');
        campo = '<textarea id="' + id + '" rows="3"' + dis + '>' + esc(t) + '</textarea>';
      } else {
        const tp = c.tipo === 'num' ? 'number' : c.tipo === 'senha' ? 'text' : 'text';
        campo = '<input id="' + id + '" type="' + tp + '" value="' + esc(val === null || val === undefined ? '' : val) + '"' + dis +
          (c.tipo === 'senha' ? ' autocomplete="new-password"' : '') + '>';
      }
      return '<div' + cls + '><label for="' + id + '">' + esc(c.rot) + '</label>' + campo + dica + '</div>';
    }).join('') + '</div>';
  }

  function lerForm(el, campos) {
    const o = {};
    campos.forEach(c => {
      const i = el.querySelector('#f_' + c.k);
      if (!i) return;
      if (c.tipo === 'cb') o[c.k] = i.checked;
      else if (c.tipo === 'num') o[c.k] = i.value === '' ? null : Number(i.value);
      else if (c.tipo === 'json') {
        try { o[c.k] = JSON.parse(i.value); } catch (e) { throw new Error('O valor de "' + c.rot + '" não é válido.'); }
      } else o[c.k] = i.value.trim();
    });
    return o;
  }

  // ---------- erros inesperados vão para o log (o Adm vê em Configurações → Log) ----------
  // Por quê: no sistema antigo os erros da tela sumiam e ninguém sabia. Aqui ficam registrados.
  // Cuidados: o mesmo erro só uma vez a cada 5 min e no máximo 20 por página aberta (não enche o log);
  // sem login não dá para gravar (o banco exige sessão), então só registra depois de entrar.
  const errosVistos = {};
  let errosConta = 0;
  function logErro(onde, msg) {
    try {
      if (!ctx || !BD.carregou) return;
      const chave = onde + '|' + msg, agora = Date.now();
      if (errosVistos[chave] && agora - errosVistos[chave] < 300000) return;
      if (++errosConta > 20) return;
      errosVistos[chave] = agora;
      BD.rpc('log_registrar', { p_acao: 'ERRO_TELA', p_alvo: String(onde).slice(0, 200),
        p_detalhe: (String(msg) + ' | versão ' + CFG.VERSAO + ' | ' + navigator.userAgent).slice(0, 1000) }).catch(() => { });
    } catch (e) { /* registrar o erro nunca pode causar outro erro */ }
  }
  window.addEventListener('error', ev => logErro((ev.filename || '').split('/').pop() + ':' + (ev.lineno || ''), ev.message || ev.error));
  window.addEventListener('unhandledrejection', ev => logErro('promessa', (ev.reason && (ev.reason.stack || ev.reason.message)) || ev.reason));

  return { registrar, abrir, ir, esc, aviso, ocupado, tarefa, janela, confirmar, formHtml, lerForm, logErro, ctx: () => ctx };
})();

/* ---------- Tela "Início": boas-vindas e como usar ---------- */
App.registrar({
  id: 'inicio',
  titulo: 'Início',
  pode: () => true,
  abrir(el, ctx) {
    const u = ctx.usuario, e = App.esc;
    const hoje = String(ctx.hoje || '').split('-').reverse().join('/');
    el.innerHTML = '<div class="card"><h2>Olá, ' + e(String(u.nome || '').split(' ')[0]) + '!</h2>' +
      '<p>Hoje: ' + e(hoje) + ' · Perfil: ' + e(u.perfil) + (u.nivel !== 'NORMAL' ? ' · ' + e(u.nivel) : '') + '</p></div>' +
      '<div class="card"><h2>Como usar</h2>' +
      '<ul style="margin:0;padding-left:20px;line-height:1.8">' +
      '<li><b>Fila</b>: fica na gaveta à esquerda. Toque na tira para abri-la; clique em <b>Atender</b> para começar um atendimento, ou em <b>Triagem</b> para preencher a ficha.</li>' +
      '<li><b>Adicionar</b>: o botão <b>+ Adicionar</b> (na gaveta) põe alguém na fila, orienta ou já atende na hora.</li>' +
      '<li><b>Atendimento</b>: a aba aqui em cima mostra quem você está atendendo, com as demandas e os botões Finalizar, Encaminhar, Devolver e Orientação.</li>' +
      '</ul></div>';
  }
});
