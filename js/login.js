/* =====================================================================================
   login.js — tela de login, troca de senha obrigatória, "esqueci a senha", tema, sair.
   E o esboço do "início" depois de entrar (a fila e o atendimento entram na parte 2).
   ===================================================================================== */
const Login = (() => {
  const $ = id => document.getElementById(id);
  const TEMAS = { '': 'Claro', 'dark': 'Escuro', 't-sepia': 'Sépia', 't-rose': 'Rosé', 't-descanso': 'Descanso' };
  let ctx = null; // o que veio do banco no entrar(): { usuario, config, hoje }

  // ---------- utilidades ----------
  function msg(id, txt, tipo) {
    const el = $(id);
    el.textContent = txt || '';
    el.className = 'msg ' + (tipo || 'err') + (txt ? '' : ' hide');
  }
  // Enquanto espera o banco: barra no topo, botões travados (evita clique duplo) e, se quiser, a marca em "onda".
  function ocupado(sim, comMarca) {
    $('carreg').classList.toggle('hide', !sim);
    document.querySelectorAll('#telaLogin button').forEach(b => { b.disabled = sim; });
    if (comMarca !== false) Marca.modo($('marcaLogin'), sim ? 'load' : '');
  }
  function mostraForm(id) {
    ['fEntrar', 'fTrocar', 'fEsqueci'].forEach(f => $(f).classList.toggle('hide', f !== id));
  }

  // ---------- tema ----------
  function temaGuardado() { try { return localStorage.getItem('cras_tema') || ''; } catch (e) { return ''; } }
  function aplicaTema(t) {
    t = Object.prototype.hasOwnProperty.call(TEMAS, t) ? t : '';
    document.documentElement.className = t;
    try { localStorage.setItem('cras_tema', t); } catch (e) { }
    if ($('selTema')) $('selTema').value = t;
  }

  // ---------- bloqueio só na tela depois de muitos erros (o limite de verdade é o do Supabase) ----------
  function chaveTent(l) { return 'cras_tent_' + String(l).trim().toLowerCase(); }
  function lerTent(l) { try { return JSON.parse(localStorage.getItem(chaveTent(l)) || '{}'); } catch (e) { return {}; } }
  function gravarTent(l, o) { try { localStorage.setItem(chaveTent(l), JSON.stringify(o)); } catch (e) { } }
  function bloqueadoAte(l) { const o = lerTent(l); return o.ate && o.ate > Date.now() ? o.ate : 0; }
  // Devolve quantas tentativas ainda restam (0 = acabou de bloquear).
  function errou(l) {
    const o = lerTent(l);
    o.n = (o.n || 0) + 1;
    if (o.n >= CFG.LOGIN_TENTATIVAS) { o.n = 0; o.ate = Date.now() + CFG.LOGIN_ESPERA_MIN * 60000; gravarTent(l, o); return 0; }
    gravarTent(l, o);
    return CFG.LOGIN_TENTATIVAS - o.n;
  }
  function acertou(l) { try { localStorage.removeItem(chaveTent(l)); } catch (e) { } }
  function hora(ms) { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }

  // ---------- entrar ----------
  async function aoEntrar(ev) {
    ev.preventDefault();
    const l = $('usuario').value.trim(), s = $('senha').value;
    if (!l || !s) return msg('mEntrar', 'Preencha usuário e senha.');
    const b = bloqueadoAte(l);
    if (b) return msg('mEntrar', 'Muitas tentativas erradas. Espere até ' + hora(b) + ' ou peça ao Adm para conferir a sua senha.');
    msg('mEntrar', '');
    ocupado(true);
    try {
      const c = await BD.entrar(l, s);
      acertou(l);
      $('senha').value = '';
      abrir(c, true);
    } catch (e) {
      if (e.credenciais) {
        const resta = errou(l);
        msg('mEntrar', resta ? e.message + (resta <= 2 ? ' Restam ' + resta + ' tentativa(s).' : '')
          : 'Muitas tentativas erradas. Espere ' + CFG.LOGIN_ESPERA_MIN + ' min ou peça ao Adm para conferir a sua senha.');
      } else {
        msg('mEntrar', e.message);
      }
    } finally {
      ocupado(false);
    }
  }

  // Depois do login (novo=true) ou ao reabrir a página com a sessão guardada (novo=false).
  function abrir(c, novo) {
    ctx = c;
    const pref = (c.usuario && c.usuario.preferencias) || {};
    if (pref.tema !== undefined) aplicaTema(pref.tema);
    Sessao.iniciar(c.config, novo, venceu);
    if (c.usuario.trocar_senha) {
      msg('mTrocar', '');
      mostraForm('fTrocar');
      $('nova1').focus();
    } else {
      mostraApp();
    }
  }

  // A sessão venceu (20 min parado ou 6 h): sai e volta para o login com o motivo.
  async function venceu(m) {
    await BD.sair();
    voltaLogin(m, 'info');
  }

  async function sair() {
    Sessao.parar();
    ocupado(true, false);
    await BD.sair();
    ocupado(false, false);
    voltaLogin('Você saiu do sistema.', 'info');
  }

  function voltaLogin(m, tipo) {
    ctx = null;
    $('telaApp').classList.add('hide');
    $('telaLogin').classList.remove('hide');
    mostraForm('fEntrar');
    msg('mEntrar', m || '', tipo);
    Marca.modo($('marcaLogin'), 'intro');
    $('usuario').focus();
  }

  // ---------- senha nova obrigatória ----------
  function confereSenha(a, b) {
    if (a.length < 6) return 'A senha precisa ter pelo menos 6 caracteres.';
    if (a !== b) return 'As duas senhas não são iguais.';
    return '';
  }
  async function aoTrocar(ev) {
    ev.preventDefault();
    const a = $('nova1').value, b = $('nova2').value, erro = confereSenha(a, b);
    if (erro) return msg('mTrocar', erro);
    ocupado(true);
    try {
      await BD.trocarSenha(a);
      $('nova1').value = ''; $('nova2').value = '';
      ctx.usuario.trocar_senha = false;
      mostraApp();
    } catch (e) {
      msg('mTrocar', e.message);
    } finally {
      ocupado(false);
    }
  }

  // ---------- esqueci a senha (pelo ajudante do Apps Script) ----------
  let esqPasso = 'A';
  function abreEsqueci() {
    esqPasso = 'A';
    $('esqUsuario').value = $('usuario').value.trim();
    $('esqA').classList.remove('hide'); $('esqB').classList.add('hide');
    msg('mEsqueci', CFG.AJUDANTE_URL ? '' : 'Por enquanto, peça ao Adm para redefinir a sua senha.', 'info');
    mostraForm('fEsqueci');
    $('esqUsuario').focus();
  }
  async function aoEsqueci(ev) {
    ev.preventDefault();
    const l = $('esqUsuario').value.trim();
    if (!l) return msg('mEsqueci', 'Digite o seu usuário.');
    ocupado(true);
    try {
      if (esqPasso === 'A') {
        await BD.ajudante('senhaPedirCodigo', { login: l });
        esqPasso = 'B';
        $('esqA').classList.add('hide'); $('esqB').classList.remove('hide');
        // Mesma mensagem com ou sem e-mail cadastrado: assim ninguém descobre quais usuários existem.
        msg('mEsqueci', 'Se o usuário tiver e-mail cadastrado, o código foi enviado. Confira também o spam.', 'info');
        $('esqCodigo').focus();
      } else {
        const cod = $('esqCodigo').value.replace(/\D/g, ''), a = $('esqNova1').value, b = $('esqNova2').value;
        if (cod.length !== 6) { msg('mEsqueci', 'O código tem 6 números.'); return; }
        const erro = confereSenha(a, b);
        if (erro) { msg('mEsqueci', erro); return; }
        await BD.ajudante('senhaComCodigo', { login: l, codigo: cod, senha: a });
        ['esqCodigo', 'esqNova1', 'esqNova2'].forEach(i => { $(i).value = ''; });
        $('usuario').value = l;
        voltaLogin('Senha trocada. Entre com a senha nova.', 'ok');
      }
    } catch (e) {
      msg('mEsqueci', e.message);
    } finally {
      ocupado(false);
    }
  }

  // ---------- início (esboço) ----------
  function mostraApp() {
    const u = ctx.usuario;
    $('telaLogin').classList.add('hide');
    $('telaApp').classList.remove('hide');
    $('oNome').textContent = String(u.nome || '').split(' ')[0];
    $('quem').textContent = u.nome + ' · ' + u.perfil + (u.nivel !== 'NORMAL' ? ' · ' + u.nivel : '');
    const hoje = String(ctx.hoje || '').split('-').reverse().join('/');
    $('oInfo').textContent = 'Hoje: ' + hoje + ' · Funções: ' + ((u.funcoes && u.funcoes.length) ? u.funcoes.join(', ') : 'nenhuma');
    $('selTema').value = temaGuardado();
  }
  async function aoMudarTema() {
    const t = $('selTema').value;
    aplicaTema(t);
    // Guarda no banco para valer em qualquer computador. Se falhar, fica só neste navegador (não é grave).
    try { await BD.rpc('minhas_preferencias', { p: { tema: t } }); } catch (e) { }
  }

  // ---------- começo ----------
  async function iniciar() {
    Marca.desenhar();
    $('versao').textContent = 'versão ' + CFG.VERSAO;
    $('selTema').innerHTML = Object.keys(TEMAS).map(k => '<option value="' + k + '">' + TEMAS[k] + '</option>').join('');
    aplicaTema(temaGuardado());

    $('fEntrar').addEventListener('submit', aoEntrar);
    $('fTrocar').addEventListener('submit', aoTrocar);
    $('fEsqueci').addEventListener('submit', aoEsqueci);
    $('bEsqueci').addEventListener('click', abreEsqueci);
    $('bVoltar').addEventListener('click', () => voltaLogin(''));
    $('selTema').addEventListener('change', aoMudarTema);
    document.querySelectorAll('[data-sair]').forEach(b => b.addEventListener('click', sair));
    // Botão "mostrar/esconder" a senha.
    document.querySelectorAll('[data-ver]').forEach(b => b.addEventListener('click', () => {
      const i = $(b.dataset.ver), ver = i.type === 'password';
      i.type = ver ? 'text' : 'password';
      b.textContent = ver ? 'esconder' : 'mostrar';
    }));

    if (!BD.carregou) return msg('mEntrar', 'Não deu para carregar a ligação com o banco. Confira a internet e recarregue a página.');
    if (/COLE-AQUI/.test(CFG.SUPABASE_URL + CFG.SUPABASE_CHAVE_PUBLICA)) {
      return msg('mEntrar', 'Falta configurar o js/config.js (endereço e chave pública do Supabase).');
    }
    // Ficou parado demais com a página fechada? Sai antes de reabrir.
    const m = Sessao.venceu();
    if (m) { Sessao.parar(); await BD.sair(); return msg('mEntrar', m, 'info'); }
    // Sessão guardada no navegador: entra direto (sem pedir a senha de novo).
    ocupado(true, false);
    try {
      const c = await BD.retomar();
      if (c) abrir(c, false); else $('usuario').focus();
    } catch (e) {
      msg('mEntrar', e.message);
    } finally {
      ocupado(false, false);
    }
  }

  document.addEventListener('DOMContentLoaded', iniciar);
  return { sair };
})();
