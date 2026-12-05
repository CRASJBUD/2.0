/* =====================================================================================
   config.js — os únicos endereços que a tela precisa. ESTE ARQUIVO É PÚBLICO (vai para o GitHub).
   Pode ter: o endereço do Supabase, a CHAVE PÚBLICA (publishable / anon) e o endereço /exec do ajudante.
   NUNCA coloque aqui: a chave secreta (sb_secret_…), senha, ID de planilha ou dado de pessoa.
   Por quê é seguro: sem login, a chave pública não lê nada (as regras de acesso do banco barram).
   ===================================================================================== */
const CFG = {
  // Supabase → Project Settings → API (ou "Data API"): "Project URL".
  SUPABASE_URL: 'https://ikfgbqfrucnyvhwecctb.supabase.co',
  // Supabase → Project Settings → API Keys: a "Publishable key" (começa com sb_publishable_).
  SUPABASE_CHAVE_PUBLICA: 'sb_publishable_0DowATEmiikT_K-iGvcspg_L8bklOYR',
  // Endereço /exec do ajudante (Apps Script). Vazio = "esqueci a senha" mostra "fale com o Adm".
  AJUDANTE_URL: 'https://script.google.com/macros/s/AKfycbw7dJEEBGiG6mFVwhGUM14hTqTUHVRtoOLcLAEt5xXEDZra5IiM1gVeo7jG7sd74Wox/exec',
  // Domínio das contas técnicas (tem que ser igual ao public.dominio_conta() do 02-usuarios.sql).
  DOMINIO_CONTA: '@cras-jb.invalid',
  // Bloqueio só na tela depois de muitos erros de senha (combinado com o Irving: o limite de verdade é o do Supabase).
  LOGIN_TENTATIVAS: 5,
  LOGIN_ESPERA_MIN: 10,
  // Valores de reserva, usados até a config do banco chegar (depois valem SESSAO_OCIOSA_MIN e SESSAO_MAX_H do banco).
  SESSAO_OCIOSA_MIN: 20,
  SESSAO_MAX_H: 6,
  // Mude a cada entrega da tela (aparece embaixo do login), para saber qual versão está aberta.
  VERSAO: '2026-12-04.16'
};
