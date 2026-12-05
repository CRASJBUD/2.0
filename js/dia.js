/* =====================================================================================
   dia.js — a tela "Dia" (gaveta → Histórico): o resumo do dia e o botão Finalizar o dia.
   Por que existe: era o Histórico → Dia do sistema antigo. O Irving quer que os dados do dia
   fiquem GUARDADOS antes de a planilha ser limpa (o banco guarda a foto: ver sql/15).
   O que fica aqui:
     • os números do dia (dia_resumo). NÃO vêm nomes de pessoas: o resumo é só contagem.
     • o contador de Ligações (manual, da equipe toda) — não é obrigatório e não trava nada.
     • "Finalizar o dia": confirma, avisa se há atendimento aberto (e deixa finalizar mesmo
       assim), e depois acompanha a limpeza da planilha de 20 em 20 segundos.
   Toda a proteção de verdade é do banco (dia_finalizar confere a sessão e registra quem fez);
   esconder ou mostrar botão aqui é só conforto.
   ===================================================================================== */
const Dia = (() => {
  const $ = id => document.getElementById(id);
  let el = null;          // onde a tela desenha
  let r = null;           // o último dia_resumo
  let pend = null;        // atendimentos abertos que o banco devolveu no Finalizar
  let timer = null;       // acompanha a limpeza da planilha
  let carregando = false;

  const e = s => App.esc(s);
  const p2 = n => ('0' + n).slice(-2);

  // 'aaaa-mm-dd' → 'dd/mm/aaaa' (sem depender do fuso do navegador).
  function diaBr(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? m[3] + '/' + m[2] + '/' + m[1] : String(iso || '');
  }
  function horaBr(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d.getTime()) ? '' : p2(d.getHours()) + ':' + p2(d.getMinutes());
  }
  // Próximo dia útil (seg a sex), só para o texto da confirmação. O banco manda o dele no fim.
  function proxUtil(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    if (!m) return '';
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
    do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6);
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  }

  // ---------- abrir ----------
  async function abrir(elemento) {
    el = elemento;
    r = null;
    pend = null;
    el.innerHTML =
      '<div class="card">' +
        '<div class="row diaHd">' +
          '<div style="flex:1"><h2>Dia <span class="tg" id="diaTag">…</span></h2>' +
            '<p class="sub" id="diaSub">Carregando o resumo…</p></div>' +
          '<button type="button" class="sec sm" id="diaAtu" title="Atualizar os números">⟳ Atualizar</button>' +
        '</div>' +
        '<div class="diaT" id="diaT"></div>' +
        '<div class="diaLig">' +
          '<span class="diaLigR">Ligações (a equipe toda)</span>' +
          '<div class="diaLigB">' +
            '<button type="button" class="sec sm" data-lig="-1" title="Uma a menos">−</button>' +
            '<input id="diaLig" inputmode="numeric" maxlength="4" value="0" title="Digite e saia do campo para salvar">' +
            '<button type="button" class="sec sm" data-lig="1" title="Uma a mais">+</button>' +
          '</div>' +
        '</div>' +
        '<div id="diaFim"></div>' +
      '</div>';
    liga();
    await carregar(false);
    agenda();
  }

  /** Os botões que não mudam quando os números são atualizados. */
  function liga() {
    const atu = $('diaAtu');
    if (atu) atu.onclick = () => carregar(true);
    const inp = $('diaLig');
    if (inp) {
      inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 4); });
      inp.addEventListener('change', () => salvarLig(inp.value));
      inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); inp.blur(); } });
    }
    el.querySelectorAll('[data-lig]').forEach(b => {
      b.onclick = () => {
        const atual = parseInt((inp && inp.value) || '0', 10) || 0;
        salvarLig(atual + Number(b.dataset.lig));
      };
    });
  }

  // ---------- carregar e desenhar ----------
  async function carregar(comBarra) {
    if (!el || carregando) return;
    carregando = true;
    try {
      const novo = comBarra === false
        ? await BD.rpc('dia_resumo')
        : await App.tarefa(() => BD.rpc('dia_resumo'));
      if (novo) { r = novo; desenha(); }
    } catch (erro) {
      if (comBarra !== false) App.aviso(erro.message || String(erro), 'err');
    } finally {
      carregando = false;
    }
  }

  function tile(n, rot, extra, cls) {
    return '<div class="t' + (cls ? ' ' + cls : '') + '"><b>' + e(n == null ? 0 : n) + '</b>' +
      '<span>' + e(rot) + '</span>' + (extra ? '<small>' + extra + '</small>' : '') + '</div>';
  }

  function desenha() {
    if (!el || !r) return;

    const tag = $('diaTag');
    if (tag) tag.textContent = diaBr(r.dia);
    const sub = $('diaSub');
    if (sub) {
      sub.innerHTML = 'Números do banco na hora (atualizado às ' + horaBr(new Date().toISOString()) + '). ' +
        (r.finalizado ? '' : 'Ainda não finalizado.');
    }

    const t = $('diaT');
    if (t) {
      t.innerHTML =
        tile(r.pessoas, 'Pessoas', 'aguardando ' + e(r.aguardando), 'main') +
        tile(r.atendimentos, 'Atendimentos', 'ADM ' + e(r.adm) + ' · Psico ' + e(r.psico)) +
        tile(r.visitas, 'Visitas') +
        tile(r.taps, 'Taps') +
        tile(r.iptu, 'IPTU') +
        tile(r.abertos, 'Em aberto', '', r.abertos ? 'am' : '') +
        tile(r.orientacoes, 'Orientações') +
        tile(r.excluidos, 'Descartados', 'excluídos da fila');
    }

    // O campo das ligações não é sobrescrito enquanto a pessoa está digitando nele.
    const inp = $('diaLig');
    if (inp && document.activeElement !== inp) inp.value = String(r.ligacoes == null ? 0 : r.ligacoes);

    const fim = $('diaFim');
    if (fim) { fim.innerHTML = htmlFim(); ligaFim(); }
  }

  function htmlFim() {
    // O dia já foi finalizado: mostra o estado da planilha (e deixa finalizar de novo).
    if (r.finalizado) {
      const p = ['Finalizado em ' + diaBr(r.dia) + ' às ' + horaBr(r.finalizado_em) +
        ' por ' + e(r.finalizado_por || '—') + (r.forcado ? ' (com atendimento aberto)' : '') + '.'];
      if (r.limpo_em) {
        p.push('Planilha limpa às ' + horaBr(r.limpo_em) +
          (r.tap === null || r.tap === undefined ? '' : ' · TAP ' + e(r.tap)) + '.');
      } else {
        p.push('<span class="spin"></span>Planilha: aguardando a cópia (o ajudante limpa em até 1 minuto).');
      }
      return '<div class="diaFimOk">' + p.map(x => '<p>' + x + '</p>').join('') +
        (r.erro ? '<p class="diaErro">TAP: ' + e(r.erro) + '</p>' : '') +
        '<div class="row fim"><button type="button" class="sec" data-finalizar>Finalizar de novo</button></div></div>';
    }

    // Há atendimento aberto: o banco devolveu a lista no Finalizar (ainda não finalizou).
    if (pend && pend.length) {
      return '<div class="diaPend"><b>Há ' + pend.length + ' atendimento(s) em aberto:</b><ul>' +
        pend.map(n => '<li>' + e(n) + '</li>').join('') + '</ul>' +
        '<p class="sub">Eles serão finalizados SEM demandas, com a observação de que não foram finalizados por quem atendia. Quem finalizar fica registrado.</p>' +
        '<div class="row fim"><button type="button" class="sec" data-cancelar>Cancelar</button>' +
        '<button type="button" class="dang" data-forcar>Finalizar mesmo assim</button></div></div>';
    }

    return '<p class="sub">O dia ainda não foi finalizado. Ao finalizar, a lista da planilha é limpa e a data passa para o próximo dia útil; os dados ficam guardados no banco.</p>' +
      '<div class="row fim"><button type="button" class="dang" data-finalizar>Finalizar o dia</button></div>';
  }

  function ligaFim() {
    const f = $('diaFim');
    if (!f) return;
    const b1 = f.querySelector('[data-finalizar]');
    if (b1) b1.onclick = () => finalizar(false);
    const b2 = f.querySelector('[data-forcar]');
    if (b2) b2.onclick = () => finalizar(true);
    const b3 = f.querySelector('[data-cancelar]');
    if (b3) b3.onclick = () => { pend = null; desenha(); };
  }

  // ---------- ações ----------
  async function salvarLig(n) {
    const v = Math.max(0, Math.min(9999, parseInt(n, 10) || 0));
    const inp = $('diaLig');
    if (inp) inp.value = String(v);
    if (r) r.ligacoes = v;
    // Sem barra de carregando de propósito: é um número da equipe, não pode travar a tela.
    try { await BD.rpc('dia_ligacoes', { p_n: v }); }
    catch (erro) { App.aviso(erro.message || String(erro), 'err'); }
  }

  async function finalizar(forcar) {
    if (!r) return;
    if (forcar) {
      const ok = await App.confirmar('Finalizar mesmo assim? ' +
        (pend ? pend.length + ' atendimento(s) em aberto ' : 'Os atendimentos em aberto ') +
        'serão encerrados SEM demandas e irão para o REGISTRO com a observação de que não foram finalizados por quem atendia.',
        'Finalizar mesmo assim', true);
      if (!ok) return;
    } else {
      const ok = await App.confirmar('Finalizar o dia ' + diaBr(r.dia) + '? ' +
        'A lista da planilha será limpa e a data vai para ' + diaBr(proxUtil(r.dia)) + '. Os dados ficam guardados no banco.',
        'Finalizar o dia', true);
      if (!ok) return;
    }

    const res = await App.tarefa(() => BD.rpc('dia_finalizar', { p_forcar: !!forcar }));
    if (!res) return;

    // O banco devolveu a lista de abertos: é só o aviso para conferir (nada foi finalizado).
    if (res.pendentes && res.pendentes.length) { pend = res.pendentes; desenha(); return; }

    pend = null;
    App.aviso(res.mensagem || 'Dia finalizado.', 'ok');
    await carregar(false);
    agenda();
  }

  // ---------- acompanhar a limpeza da planilha ----------
  // Enquanto o dia está finalizado e o ajudante ainda não limpou, relê o resumo de 20 em 20 s.
  // Para sozinho quando a pessoa sai da tela (o App sabe qual tela está aberta).
  function agenda() {
    if (timer) { clearInterval(timer); timer = null; }
    if (!r || !r.finalizado || r.limpo_em) return;
    timer = setInterval(() => {
      if (App.atual() !== 'dia') { clearInterval(timer); timer = null; return; }
      if (r && r.finalizado && !r.limpo_em) carregar(false);
      else { clearInterval(timer); timer = null; }
    }, 20000);
  }

  App.registrar({ id: 'dia', titulo: 'Dia', pode: () => true, abrir: abrir, menu: false });
  return { abrir };
})();
