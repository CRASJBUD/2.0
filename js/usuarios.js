/* =====================================================================================
   usuarios.js — tela de Usuários (só Adm).
   • Lista: lê a tabela usuarios (o banco só entrega todas as linhas para Adm).
   • Salvar: função usuario_salvar do banco. As regras de Master, Adm e GERADM estão LÁ;
     aqui a tela só trava os campos que a pessoa não pode mexer, para não ter surpresa.
   • Conta técnica e senha provisória: ajudante (criarConta, redefinirSenha).
   ===================================================================================== */
const Usuarios = (() => {
  const e = App.esc;
  const PERFIS = [['OFICIAL', 'OFICIAL'], ['PSICOSSOCIAL', 'PSICOSSOCIAL'], ['GERAL', 'GERAL']];
  // Funções específicas (ninguém tem automaticamente, nem o Master).
  const FUNCOES = [['CI', 'CI (Comunicação Interna)'], ['COND', 'Condicionalidade'], ['CASOS', 'Casos de rede'],
    ['GESTAO', 'Gestão (linha 12 da estatística)'], ['PDF', 'PDF do mês da estatística'], ['GERADM', 'Gerenciar administradores'],
    ['CONFIG', 'Configurações do sistema']];
  const COLS = 'id,login,nome,email,cpf,perfil,nivel,funcoes,cargo,registro,ativo,trocar_senha,auth_id';

  let lista = [], el = null, filtro = '', verDesativados = false;

  // ---------- regras (espelho das do banco, só para travar a tela) ----------
  function eu() { return App.ctx().usuario; }
  function geraAdm() { const u = eu(); return u.master || u.geradm; }
  function podeEditar(alvo) {
    const u = eu();
    if (!u.adm) return false;
    if (alvo.nivel === 'MASTER' && alvo.id !== u.id) return false;
    if (alvo.nivel === 'ADM' && alvo.id !== u.id && !geraAdm()) return false;
    return true;
  }

  // ---------- carregar e desenhar ----------
  async function carregar() {
    const r = await App.tarefa(async () => {
      const { data, error } = await BD.cli.from('usuarios').select(COLS).order('nome');
      if (error) throw BD.traduz(error);
      return data;
    });
    if (r) { lista = r; desenhar(); }
  }

  function abrir(elemento) {
    el = elemento;
    el.innerHTML = App.cfgFaixa('usuarios') + '<div class="card"><div class="row"><h2 class="cresce" style="margin:0">Usuários</h2>' +
      '<button type="button" id="uNovo">+ Novo usuário</button></div>' +
      '<div class="row" style="margin-top:10px"><input id="uBusca" class="cresce" placeholder="Procurar por nome ou login" style="margin:0">' +
      '<label class="cb"><input type="checkbox" id="uDes"> mostrar desativados</label></div>' +
      '<div id="uLista"><p class="mut">Carregando…</p></div></div>';
    el.querySelector('#uNovo').onclick = () => editar(null);
    el.querySelector('#uBusca').oninput = ev => { filtro = ev.target.value.trim().toLowerCase(); desenhar(); };
    el.querySelector('#uDes').onchange = ev => { verDesativados = ev.target.checked; desenhar(); };
    App.cfgLiga(el);
    carregar();
  }

  function desenhar() {
    if (!el) return;
    const itens = lista.filter(u => (verDesativados || u.ativo) &&
      (!filtro || (u.nome + ' ' + u.login).toLowerCase().indexOf(filtro) >= 0));
    el.querySelector('#uLista').innerHTML = itens.length ? itens.map(u => {
      const tags = [];
      if (u.nivel !== 'NORMAL') tags.push('<span class="tg az">' + e(u.nivel) + '</span>');
      (u.funcoes || []).forEach(f => tags.push('<span class="tg ro">' + e(f) + '</span>'));
      if (!u.auth_id) tags.push('<span class="tg vm">sem conta</span>');
      else if (u.trocar_senha) tags.push('<span class="tg am">senha provisória</span>');
      if (!u.email) tags.push('<span class="tg">sem e-mail</span>');
      if (!u.ativo) tags.push('<span class="tg vm">desativado</span>');
      return '<div class="lin' + (u.ativo ? '' : ' apagado') + '"><div class="txt"><b>' + e(u.nome) + '</b>' +
        '<small>' + e(u.login) + ' · ' + e(u.perfil) + (u.cargo ? ' · ' + e(u.cargo) : '') + '</small><div>' + tags.join('') + '</div></div>' +
        '<button type="button" class="sec sm" data-id="' + e(u.id) + '">' + (podeEditar(u) ? 'Editar' : 'Ver') + '</button></div>';
    }).join('') : '<p class="mut">Ninguém encontrado.</p>';
    el.querySelectorAll('#uLista [data-id]').forEach(b => { b.onclick = () => editar(lista.find(u => u.id === b.dataset.id)); });
  }

  // ---------- janela de edição ----------
  function campos(alvo) {
    const u = eu(), novo = !alvo, pode = novo || podeEditar(alvo);
    const nivelLivre = pode && geraAdm() && (novo || (alvo.id !== u.id && alvo.nivel !== 'MASTER'));
    const niveis = (alvo && alvo.nivel === 'MASTER') ? [['MASTER', 'MASTER']] : [['NORMAL', 'NORMAL'], ['ADM', 'ADM']];
    return [
      { k: 'login', rot: 'Login (usuário)', dis: !novo, dica: novo ? 'Minúsculas, sem espaço nem acento. Não muda depois.' : 'O login não muda depois de criado.' },
      { k: 'nome', rot: 'Nome completo', dis: !pode, dica: 'Vai no REGISTRO e nas assinaturas.' },
      { k: 'perfil', rot: 'Perfil', tipo: 'sel', ops: PERFIS, dis: !pode },
      { k: 'nivel', rot: 'Nível', tipo: 'sel', ops: niveis, dis: !nivelLivre, dica: nivelLivre ? '' : 'Só o Master (ou quem gerencia administradores) muda; ninguém muda o próprio.' },
      { k: 'email', rot: 'E-mail (para recuperar a senha)', dis: !pode },
      { k: 'cpf', rot: 'CPF', dis: !pode },
      { k: 'cargo', rot: 'Cargo / função', dis: !pode },
      { k: 'registro', rot: 'Registro profissional', dis: !pode }
    ];
  }

  function editar(alvo) {
    const u = eu(), novo = !alvo, pode = novo || podeEditar(alvo);
    const cs = campos(alvo);
    const v = alvo ? Object.assign({}, alvo) : { perfil: 'OFICIAL', nivel: 'NORMAL', funcoes: [], ativo: true };
    const fun = FUNCOES.map(f => {
      const travar = !pode || ((f[0] === 'GERADM' || f[0] === 'CONFIG') && !geraAdm());
      return '<label class="cb"><input type="checkbox" data-fun="' + f[0] + '"' + ((v.funcoes || []).indexOf(f[0]) >= 0 ? ' checked' : '') + (travar ? ' disabled' : '') + '> ' + e(f[1]) + '</label>';
    }).join('');
    const ativoTrava = !pode || (alvo && (alvo.nivel === 'MASTER' || alvo.id === u.id));
    let rodape = '';
    if (novo) {
      rodape = '<label for="uSenha">Senha provisória</label><div class="row"><input id="uSenha" class="cresce" autocomplete="off" style="margin:0">' +
        '<button type="button" class="sec sm" id="uGerar">gerar</button></div>' +
        '<div class="dica" style="margin-top:4px">A pessoa troca no 1º acesso. Anote para passar a ela.</div>';
    } else if (pode) {
      const bts = [];
      if (!alvo.auth_id) bts.push('<button type="button" class="sec sm" id="uConta">Criar conta</button>');
      else if (alvo.id !== u.id) bts.push('<button type="button" class="sec sm" id="uRedef">Redefinir senha</button>');
      if (bts.length) rodape = '<div class="row" style="margin-top:6px">' + bts.join('') + '</div>';
    }
    const j = App.janela('<h2>' + (novo ? 'Novo usuário' : e(alvo.nome)) + '</h2>' + App.formHtml(cs, v) +
      '<h3>Funções específicas</h3><div class="cbs">' + fun + '</div>' +
      '<label class="cb"><input type="checkbox" id="uAtivo"' + (v.ativo ? ' checked' : '') + (ativoTrava ? ' disabled' : '') + '> Ativo (pode entrar no sistema)</label>' +
      rodape +
      '<div class="row fim"><button type="button" class="sec" data-n>' + (pode ? 'Cancelar' : 'Fechar') + '</button>' +
      (pode ? '<button type="button" data-s>Salvar</button>' : '') + '</div>', true);
    const q = s => j.el.querySelector(s);
    q('[data-n]').onclick = j.fechar;
    if (q('#uGerar')) q('#uGerar').onclick = () => { q('#uSenha').value = senhaProvisoria(); };
    if (q('#uConta')) q('#uConta').onclick = () => { j.fechar(); criarConta(alvo); };
    if (q('#uRedef')) q('#uRedef').onclick = () => { j.fechar(); redefinir(alvo); };
    if (!pode) return;
    q('[data-s]').onclick = async () => {
      let d;
      try { d = App.lerForm(j.el, cs); } catch (x) { return App.aviso(x.message, 'err'); }
      d.funcoes = Array.from(j.el.querySelectorAll('[data-fun]:checked')).map(i => i.dataset.fun).sort();
      d.ativo = q('#uAtivo').checked;
      d.login = String(d.login || '').toLowerCase();
      if (novo) {
        if (!/^[a-z0-9._-]{2,30}$/.test(d.login)) return App.aviso('Login inválido: use minúsculas, números, ponto, hífen ou sublinhado.', 'err');
        const senha = q('#uSenha').value.trim();
        if (CFG.AJUDANTE_URL && senha.length < 6) return App.aviso('A senha provisória precisa ter pelo menos 6 caracteres.', 'err');
        q('[data-s]').disabled = true;
        const id = await App.tarefa(() => BD.rpc('usuario_salvar', { d: d }));
        q('[data-s]').disabled = false;
        if (!id) return;
        j.fechar();
        await contaNova(d.login, senha);
      } else {
        // Só manda o que mudou (o banco mantém o resto).
        const mud = { id: alvo.id };
        cs.forEach(c => { if (!c.dis && String(d[c.k] || '') !== String(alvo[c.k] || '')) mud[c.k] = d[c.k]; });
        if (d.funcoes.join(',') !== (alvo.funcoes || []).slice().sort().join(',')) mud.funcoes = d.funcoes;
        if (d.ativo !== alvo.ativo) mud.ativo = d.ativo;
        if (Object.keys(mud).length === 1) { j.fechar(); return; }
        if (mud.ativo === false && !(await App.confirmar('Desativar ' + alvo.nome + '? Ela sai do sistema na hora.', 'Desativar', true))) return;
        q('[data-s]').disabled = true;
        const ok = await App.tarefa(() => BD.rpc('usuario_salvar', { d: mud }).then(() => true), 'Usuário salvo.');
        q('[data-s]').disabled = false;
        if (ok) { j.fechar(); carregar(); }
      }
    };
  }

  // ---------- contas e senhas (ajudante) ----------
  function senhaProvisoria() {
    const n = new Uint32Array(1);
    crypto.getRandomValues(n);
    return 'Cras' + String(n[0] % 1000000).padStart(6, '0');
  }

  // Mostra o que passar para a pessoa (usuário e senha provisória).
  function mostraAcesso(login, senha, titulo) {
    const j = App.janela('<h2>' + e(titulo) + '</h2><p>Passe para a pessoa:</p>' +
      '<p>Usuário: <b>' + e(login) + '</b><br>Senha provisória: <b>' + e(senha) + '</b></p>' +
      '<p class="mut">No 1º acesso o sistema pede para ela criar a própria senha.</p>' +
      '<div class="row fim"><button type="button" data-n>Ok</button></div>');
    j.el.querySelector('[data-n]').onclick = j.fechar;
  }

  async function contaNova(login, senha) {
    if (!CFG.AJUDANTE_URL) {
      App.aviso('Usuário salvo. A conta técnica ainda precisa ser criada (o ajudante não está ligado).', 'err');
      return carregar();
    }
    const ok = await App.tarefa(() => BD.ajudante('criarConta', { login: login, senha: senha }).then(() => true));
    await carregar();
    if (ok) mostraAcesso(login, senha, 'Usuário criado');
    else App.aviso('Usuário salvo, mas a conta não foi criada. Abra o usuário e clique em "Criar conta".', 'err');
  }

  function pedeSenha(titulo, fn) {
    const j = App.janela('<h2>' + e(titulo) + '</h2><label for="pSenha">Senha provisória</label>' +
      '<div class="row"><input id="pSenha" class="cresce" autocomplete="off" style="margin:0" value="' + senhaProvisoria() + '"></div>' +
      '<div class="dica" style="margin-top:4px">A pessoa troca no próximo acesso. As sessões abertas dela são encerradas.</div>' +
      '<div class="row fim"><button type="button" class="sec" data-n>Cancelar</button><button type="button" data-s>Confirmar</button></div>');
    j.el.querySelector('[data-n]').onclick = j.fechar;
    j.el.querySelector('[data-s]').onclick = async () => {
      const s = j.el.querySelector('#pSenha').value.trim();
      if (s.length < 6) return App.aviso('A senha precisa ter pelo menos 6 caracteres.', 'err');
      j.fechar();
      await fn(s);
    };
  }

  function criarConta(alvo) {
    pedeSenha('Criar conta de ' + alvo.nome, async s => {
      const ok = await App.tarefa(() => BD.ajudante('criarConta', { login: alvo.login, senha: s }).then(() => true));
      await carregar();
      if (ok) mostraAcesso(alvo.login, s, 'Conta criada');
    });
  }

  function redefinir(alvo) {
    pedeSenha('Redefinir a senha de ' + alvo.nome, async s => {
      const ok = await App.tarefa(() => BD.ajudante('redefinirSenha', { usuario_id: alvo.id, senha: s }).then(() => true));
      await carregar();
      if (ok) mostraAcesso(alvo.login, s, 'Senha redefinida');
    });
  }

  // menu: false = fora da barra de abas; abre pelo menu da conta → Configurações (1ª parte, como hoje).
  App.registrar({ id: 'usuarios', titulo: 'Usuários', pode: u => u.adm, abrir: abrir, menu: false });
  return { carregar };
})();
