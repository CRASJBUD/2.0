/* =====================================================================================
   conta.js — coisas da própria conta: trocar a senha (botão "Senha" no topo).
   A troca vai direto para o Supabase (não depende do Google).
   ===================================================================================== */
const Conta = (() => {
  function trocarSenha() {
    const j = App.janela(
      '<h2>Trocar a minha senha</h2>' +
      '<label for="cNova1">Senha nova</label><input id="cNova1" type="password" autocomplete="new-password">' +
      '<label for="cNova2">Repita a senha nova</label><input id="cNova2" type="password" autocomplete="new-password">' +
      '<div class="dica">Pelo menos 6 caracteres. As outras abas e computadores continuam abertos.</div>' +
      '<div class="row fim"><button type="button" class="sec" data-n>Cancelar</button><button type="button" data-s>Salvar</button></div>');
    const q = s => j.el.querySelector(s);
    q('[data-n]').onclick = j.fechar;
    q('[data-s]').onclick = async () => {
      const a = q('#cNova1').value, b = q('#cNova2').value;
      if (a.length < 6) return App.aviso('A senha precisa ter pelo menos 6 caracteres.', 'err');
      if (a !== b) return App.aviso('As duas senhas não são iguais.', 'err');
      q('[data-s]').disabled = true;
      const ok = await App.tarefa(() => BD.trocarSenha(a).then(() => true), 'Senha trocada.');
      q('[data-s]').disabled = false;
      if (ok) j.fechar();
    };
  }
  return { trocarSenha };
})();
