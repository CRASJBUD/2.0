/* =====================================================================================
   sessao.js — as duas regras de tempo da sessão (iguais às de hoje):
     • parado (sem tecla nem clique) por 20 min → sai sozinho;
     • 6 h depois do login → sai sozinho, mesmo mexendo.
   Os números vêm da config do banco (SESSAO_OCIOSA_MIN, SESSAO_MAX_H); config.js só tem a reserva.
   O banco também confere as 6 h (função eu()), então burlar a tela não adianta.
   O "último movimento" fica no localStorage: assim várias abas abertas contam juntas.
   ===================================================================================== */
const Sessao = (() => {
  const K_ATIV = 'cras_ultima_atividade';
  const K_LOGIN = 'cras_login_em';
  let ociosaMin = CFG.SESSAO_OCIOSA_MIN, maxH = CFG.SESSAO_MAX_H;
  let relogio = null, aoVencer = null, ultimaGravacao = 0;

  function ler(k) { try { return Number(localStorage.getItem(k)) || 0; } catch (e) { return 0; } }
  function gravar(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) { /* navegador sem localStorage: segue só com a memória */ } }
  function apagar(k) { try { localStorage.removeItem(k); } catch (e) { } }

  // Grava o movimento no máximo a cada 15 s (não precisa a cada tecla).
  function mexeu() {
    const agora = Date.now();
    if (agora - ultimaGravacao > 15000) { ultimaGravacao = agora; gravar(K_ATIV, agora); }
  }

  // Motivo de ter vencido, ou '' se ainda vale.
  function venceu() {
    const agora = Date.now(), ativ = ler(K_ATIV), ini = ler(K_LOGIN);
    if (ini && agora - ini > maxH * 3600000) return 'Sua sessão passou de ' + maxH + ' h. Entre de novo.';
    if (ativ && agora - ativ > ociosaMin * 60000) return 'Você saiu porque ficou ' + ociosaMin + ' min sem mexer no sistema.';
    return '';
  }

  // Chamado quando o login acabou de dar certo (novo=true) ou quando a página reabriu com sessão guardada.
  // config = a config pública que veio do banco; fn = o que fazer quando vencer.
  function iniciar(config, novo, fn) {
    if (config && config.SESSAO_OCIOSA_MIN) ociosaMin = Number(config.SESSAO_OCIOSA_MIN) || ociosaMin;
    if (config && config.SESSAO_MAX_H) maxH = Number(config.SESSAO_MAX_H) || maxH;
    aoVencer = fn;
    if (novo || !ler(K_LOGIN)) gravar(K_LOGIN, Date.now());
    ultimaGravacao = 0;
    mexeu();
    ['keydown', 'pointerdown'].forEach(ev => document.addEventListener(ev, mexeu, { passive: true }));
    clearInterval(relogio);
    relogio = setInterval(conferir, 30000);
  }

  function conferir() {
    const m = venceu();
    if (m && aoVencer) { parar(); aoVencer(m); }
  }

  function parar() {
    clearInterval(relogio); relogio = null;
    ['keydown', 'pointerdown'].forEach(ev => document.removeEventListener(ev, mexeu));
    apagar(K_ATIV); apagar(K_LOGIN);
  }

  return { iniciar, parar, venceu };
})();
