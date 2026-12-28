// Salta · conferência das chaves dos avisos
// Sem novidade de prova, o envio termina antes de usar qualquer chave. Uma chave errada só apareceria no
// dia do torneio, com ninguém recebendo aviso. Aqui ela é conferida em toda rodada.
// As mensagens dizem o NOME do segredo com problema, nunca o valor: o registro da rodada é público.
import { createECDH } from 'node:crypto';

const NOMES = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'];

function fazemPar(publica, privada) {
  try {
    const par = createECDH('prime256v1');
    par.setPrivateKey(Buffer.from(privada, 'base64url'));
    return par.getPublicKey('base64url') === publica.replace(/=+$/, '');
  } catch { return false; }   // texto que nem é uma chave
}

// Devolve a lista de problemas; vazia quer dizer que está tudo certo.
export async function conferirSegredos(env, paginaDoApp, buscar = fetch) {
  const faltam = NOMES.filter(n => !env[n]);
  if (faltam.length === NOMES.length) return [];   // sem avisos configurados
  if (faltam.length) return [`Falta cadastrar: ${faltam.join(', ')}.`];
  const { SUPABASE_URL, SUPABASE_SECRET_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = env;
  const problemas = [];
  if (!fazemPar(VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)) problemas.push('VAPID_PRIVATE_KEY não faz par com a VAPID_PUBLIC_KEY.');
  // quem ativou os avisos se inscreveu com a chave do app; com outra, nenhum aviso chega
  if (!paginaDoApp.includes(VAPID_PUBLIC_KEY)) problemas.push('VAPID_PUBLIC_KEY não é a mesma que está no app (index.html).');
  if (!/^(mailto:|https:\/\/)/.test(VAPID_SUBJECT)) problemas.push('VAPID_SUBJECT precisa começar com mailto: ou https://.');
  if (!/^https:\/\//.test(SUPABASE_URL)) return [...problemas, 'SUPABASE_URL não é um endereço https.'];

  const base = SUPABASE_URL.replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
  try {
    const r = await buscar(`${base}/rest/v1/inscricoes?select=endpoint&limit=1`, {
      headers: { apikey: SUPABASE_SECRET_KEY, Authorization: `Bearer ${SUPABASE_SECRET_KEY}` }, signal: AbortSignal.timeout(15000),
    });
    if (r.status === 401 || r.status === 403) problemas.push('SUPABASE_SECRET_KEY foi recusada pelo Supabase.');
  } catch { /* Supabase fora do ar não é chave errada; a próxima rodada confere de novo */ }
  return problemas;
}
