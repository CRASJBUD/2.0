/* =====================================================================================
   bd.js — TODA conversa com o Supabase passa por aqui (login, sair, ler, gravar, funções do banco)
   e com o ajudante do Apps Script. As telas não chamam o Supabase direto: chamam BD.algumaCoisa().
   Por quê: um lugar só para traduzir os erros para português e para trocar detalhes no futuro.
   Precisa da biblioteca supabase-js (carregada no index.html, versão fixa) e do config.js.
   ===================================================================================== */
const BD = (() => {
  // Se a biblioteca não carregou (internet caiu, CDN fora), avisa em vez de quebrar a página inteira.
  if (typeof supabase === 'undefined') {
    const falta = async () => { throw new Error('Não deu para carregar a ligação com o banco. Confira a internet e recarregue a página.'); };
    return { cli: null, carregou: false, emailDe: l => l, traduz: e => e, rpc: falta, entrar: falta, retomar: falta, sair: async () => {}, trocarSenha: falta, ajudante: falta };
  }
  // O cliente guarda a sessão no navegador (localStorage) e renova o token sozinho.
  const cli = supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_CHAVE_PUBLICA, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'cras-novo-sessao' }
  });

  // "Fulano " → "fulano@cras-jb.invalid" (a conta técnica; a pessoa nunca vê isso).
  function emailDe(login) {
    return String(login || '').trim().toLowerCase() + CFG.DOMINIO_CONTA;
  }

  // Erros do Supabase/rede → mensagem em português para a pessoa.
  function traduz(e) {
    const m = String((e && (e.message || e.error_description || e.msg)) || e || '');
    const st = e && e.status;
    let txt = m;
    if (/invalid login credentials/i.test(m)) txt = 'Usuário ou senha incorretos.';
    else if (st === 429 || /rate limit|too many/i.test(m)) txt = 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';
    else if (/password should be at least/i.test(m)) txt = 'A senha está curta demais. ' + (m.match(/\d+/) ? 'Use pelo menos ' + m.match(/\d+/)[0] + ' caracteres.' : '');
    else if (/should be different/i.test(m)) txt = 'A senha nova precisa ser diferente da atual.';
    else if (/weak|pwned|leaked/i.test(m)) txt = 'Essa senha é fraca ou conhecida demais. Escolha outra.';
    else if (/failed to fetch|networkerror|load failed/i.test(m)) txt = 'Sem conexão com o banco. Confira a internet e tente de novo.';
    else if (/jwt expired|invalid jwt|session.*(missing|not found)/i.test(m)) txt = 'Sua sessão venceu. Entre de novo.';
    const erro = new Error(txt);
    erro.original = m;
    erro.credenciais = /invalid login credentials/i.test(m);
    return erro;
  }

  // Chama uma função do banco (as "rpc" criadas nos arquivos SQL). Devolve o resultado ou lança o erro já traduzido.
  async function rpc(nome, args) {
    const { data, error } = await cli.rpc(nome, args || {});
    if (error) throw traduz(error);
    return data;
  }

  // Login: confere a senha no Supabase Auth e depois pede ao banco o "contexto" (usuário + config).
  async function entrar(login, senha) {
    const { error } = await cli.auth.signInWithPassword({ email: emailDe(login), password: senha });
    if (error) throw traduz(error);
    try {
      return await rpc('entrar', { novo: true });
    } catch (e) {
      // Senha certa, mas o usuário está desativado ou sem cadastro: não deixa a sessão aberta à toa.
      await sair();
      throw e;
    }
  }

  // Ao abrir a página: se já há sessão guardada no navegador, devolve o contexto; senão, null.
  async function retomar() {
    const { data } = await cli.auth.getSession();
    if (!data || !data.session) return null;
    try {
      return await rpc('entrar', { novo: false });
    } catch (e) {
      await sair();
      throw e;
    }
  }

  // Sair só deste navegador (os outros computadores da pessoa continuam como estão).
  async function sair() {
    try { await cli.auth.signOut({ scope: 'local' }); } catch (e) { /* sem internet: a sessão local é apagada assim mesmo */ }
  }

  // Trocar a própria senha: direto no Supabase (não precisa do Google), depois tira a obrigação de trocar.
  async function trocarSenha(nova) {
    const { error } = await cli.auth.updateUser({ password: nova });
    if (error) throw traduz(error);
    await rpc('senha_trocada');
  }

  // Ajudante do Apps Script (/exec). Vai como text/plain para o navegador não fazer a "pergunta prévia"
  // (CORS), que o Apps Script não sabe responder. Com sessão, manda o token para o ajudante saber quem pediu.
  async function ajudante(acao, dados) {
    if (!CFG.AJUDANTE_URL) throw new Error('O ajudante ainda não está ligado. Fale com o Adm.');
    const { data } = await cli.auth.getSession();
    const corpo = Object.assign({}, dados || {}, { acao: acao, token: data && data.session ? data.session.access_token : '' });
    let r;
    try {
      r = await fetch(CFG.AJUDANTE_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(corpo) });
    } catch (e) {
      if (typeof App !== 'undefined') App.logErro('ajudante:' + acao, 'sem resposta do Google: ' + e.message);
      throw new Error('O Google não respondeu agora. Tente de novo em alguns minutos.');
    }
    let j;
    try { j = await r.json(); } catch (e) {
      if (typeof App !== 'undefined') App.logErro('ajudante:' + acao, 'resposta não é JSON (HTTP ' + r.status + ')');
      throw new Error('Resposta estranha do ajudante. Tente de novo.');
    }
    if (!j || j.ok !== true) throw new Error((j && j.erro) || 'O ajudante recusou o pedido.');
    return j.dados;
  }

  return { cli, carregou: true, emailDe, traduz, rpc, entrar, retomar, sair, trocarSenha, ajudante };
})();
