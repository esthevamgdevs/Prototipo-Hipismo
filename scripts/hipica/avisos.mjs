// Salta · envio de notificações
// Roda no fim de cada coleta: cruza as novidades (novidades.mjs) com o que cada inscrito
// acompanha e envia os avisos por web push. As inscrições ficam no Supabase do Salta.
//
// Segredos esperados (GitHub Actions): SUPABASE_URL, SUPABASE_SECRET_KEY,
// VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT. Sem eles, o envio é pulado.
import fs from 'node:fs/promises';
import path from 'node:path';
import { CAT_INFANTIL, abreviar } from './estatisticas.mjs';

const MAX_POR_PESSOA = 4;          // avisos por pessoa em cada rodada
const ESPERA_MAX_MS = 10000;        // tempo máximo de espera por envio: um endereço que não responde não trava a rodada
const POR_PAGINA = 1000;            // limite de linhas por pedido do Supabase

// Lê todas as linhas de uma consulta do Supabase, de 1.000 em 1.000
export async function lerTudo(url, headers) {
  const todas = [];
  for (let offset = 0; ; offset += POR_PAGINA) {
    const r = await fetch(`${url}&limit=${POR_PAGINA}&offset=${offset}`, { headers, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const pagina = await r.json();
    todas.push(...pagina);
    if (pagina.length < POR_PAGINA) return todas;
  }
}

// Endereço do banco e cabeçalhos com a chave secreta
export function conexao() {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
  return {
    base: SUPABASE_URL.replace(/\/+$/, '').replace(/\/rest\/v1$/, ''),
    H: { apikey: SUPABASE_SECRET_KEY, Authorization: `Bearer ${SUPABASE_SECRET_KEY}`, 'Content-Type': 'application/json' },
  };
}

// Reserva os avisos de uma pessoa ANTES de enviar. Quem decide é o banco, numa operação só: a regra
// única (endpoint, chave) aceita cada aviso uma vez e devolve só os que entraram agora. Se duas rodadas
// se cruzarem, cada aviso fica com uma delas.
async function reservar(base, headers, endpoint, chaves) {
  const r = await fetch(`${base}/rest/v1/enviados?on_conflict=endpoint,chave&select=chave`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'resolution=ignore-duplicates,return=representation' },
    body: JSON.stringify(chaves.map(c => ({ endpoint, chave: c }))),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return new Set((await r.json()).map(x => x.chave));
}
// O aviso não saiu: devolve a reserva, para uma próxima rodada poder tentar.
const devolver = (base, headers, endpoint, c) =>
  fetch(`${base}/rest/v1/enviados?endpoint=eq.${encodeURIComponent(endpoint)}&chave=eq.${encodeURIComponent(c)}`,
    { method: 'DELETE', headers, signal: AbortSignal.timeout(15000) }).catch(() => {});

// Entrega de verdade. Fica separada para os testes poderem passar uma de mentira.
async function prepararEnvio() {
  const { default: webpush } = await import('web-push');
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  return (assinatura, corpo) => webpush.sendNotification(assinatura, corpo, { TTL: 60 * 60 * 24, timeout: ESPERA_MAX_MS });
}

const chave = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const PEQ = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'na', 'no', 'ao', 'a', 'o', 'du', 'van', 'von', 'del', 'la', 'le']);
const titulo = s => String(s || '').toLowerCase().split(/\s+/).map((w, i) =>
  (i > 0 && PEQ.has(w)) ? w : w.replace(/(^|[^a-zà-ÿ])([a-zà-ÿ])/g, (_, a, b) => a + b.toUpperCase())).join(' ');
const alt = h => h == null ? '' : h.toFixed(2).replace('.', ',') + 'm';
const numProva = p => String(p.numero || '').replace(/^0+(?=\d)/, '');

export async function enviarAvisos({ saida, resultados, programacoes, enviar }) {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) {
    console.log('Avisos: segredos não configurados, envio pulado.');
    return { enviados: 0 };
  }
  const { base, H } = conexao();
  enviar ??= await prepararEnvio();   // antes de olhar as novidades: biblioteca faltando tem que aparecer hoje

  if (!resultados.length && !programacoes.length) {
    console.log('Avisos: nenhuma novidade nesta rodada.');
    return { enviados: 0 };
  }

  // 1) Quem está inscrito
  // O Supabase devolve no máximo 1.000 linhas por pedido: lê em páginas até acabar.
  let inscricoes;
  try { inscricoes = await lerTudo(`${base}/rest/v1/inscricoes?select=endpoint,p256dh,auth,seguindo,torneios,avisos&order=endpoint`, H); }
  catch (e) { console.warn(`Avisos: não deu para ler as inscrições (${e.message}).`); return { enviados: 0, semLeitura: true }; }
  if (!inscricoes.length) { console.log('Avisos: ninguém inscrito ainda.'); return { enviados: 0 }; }

  // 2) Pódios das provas novas
  const cacheTorneio = new Map();
  const lerTorneio = async id => {
    if (!cacheTorneio.has(id)) {
      try { cacheTorneio.set(id, JSON.parse(await fs.readFile(path.join(saida, 't', `${id}.json`), 'utf8'))); }
      catch { cacheTorneio.set(id, null); }
    }
    return cacheTorneio.get(id);
  };
  const podios = [];
  for (const { t, p } of resultados) {
    const dados = await lerTorneio(t.id);
    const infantil = CAT_INFANTIL.test(`${p.nome || ''} ${p.desc || ''}`);
    for (const l of dados?.provas?.[String(p.id)] || []) {
      if (l.p > 3 || l.s) continue;
      podios.push({ t, p, l, ck: chave(l.c), hk: chave(l.h), infantil });
    }
  }

  // 3) Montar, reservar e enviar
  let enviados = 0, expirados = 0, falhas = 0, semReserva = 0;
  for (const i of inscricoes) {
    const segue = new Set((i.seguindo || []).map(s => `${s.tipo}:${s.k}`));
    const salvos = new Set((i.torneios || []).map(Number));
    const prefs = i.avisos || {};
    const msgs = [];

    if (prefs.podio !== false) {
      for (const pd of podios) {
        const pelaPessoa = segue.has(`cavaleiros:${pd.ck}`), peloCavalo = segue.has(`cavalos:${pd.hk}`);
        if (!pelaPessoa && !peloCavalo) continue;
        const nome = pd.infantil ? abreviar(pd.l.c) : titulo(pd.l.c);
        msgs.push({
          chave: `res:${pd.p.id}:${pelaPessoa ? pd.ck : pd.hk}`,
          titulo: pd.l.p === 1 ? 'Vitória de quem você segue' : 'Pódio de quem você segue',
          texto: `${nome} ficou em ${pd.l.p}º na Prova ${numProva(pd.p)} · ${alt(pd.p.altura)} com ${titulo(pd.l.h)} (${titulo(pd.t.nome)})`,
          url: `./#t=${pd.t.id}&p=${pd.p.id}`,
          tag: `prova-${pd.p.id}`,
        });
      }
    }
    if (prefs.programa !== false) {
      for (const t of programacoes) {
        if (!salvos.has(t.id)) continue;
        msgs.push({
          chave: `prog:${t.id}`,
          titulo: 'Programação publicada',
          texto: `${titulo(t.nome)} publicou ${t.provas.length} provas.`,
          url: `./#t=${t.id}`,
          tag: `torneio-${t.id}`,
        });
      }
    }

    if (!msgs.length) continue;
    let reservados;
    try { reservados = await reservar(base, H, i.endpoint, [...new Set(msgs.map(m => m.chave))]); }
    catch (e) {   // sem reserva não envia: melhor faltar um aviso do que repetir
      console.warn(`Avisos: o banco não aceitou a reserva (${e.message}).`);
      semReserva++;
      continue;
    }
    const pendentes = msgs.filter(m => reservados.has(m.chave));
    if (!pendentes.length) continue;
    // muitos de uma vez viram um resumo, para não encher a tela de ninguém
    let fila = pendentes;
    if (pendentes.length > MAX_POR_PESSOA) {
      fila = pendentes.slice(0, MAX_POR_PESSOA - 1);
      fila.push({ chaves: pendentes.slice(MAX_POR_PESSOA - 1).map(m => m.chave), titulo: 'Mais novidades no Salta', texto: `E mais ${pendentes.length - fila.length} resultados de quem você segue.`, url: './', tag: 'resumo' });
    }

    const assinatura = { endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } };
    const saiu = new Set(), naoSaiu = new Set();
    let expirou = false;
    for (const m of fila) {
      try {
        await enviar(assinatura, JSON.stringify({ titulo: m.titulo, texto: m.texto, url: m.url, tag: m.tag }));
        enviados++;
        for (const c of m.chaves || [m.chave]) saiu.add(c);
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) { expirou = true; break; }
        falhas++;
        for (const c of m.chaves || [m.chave]) naoSaiu.add(c);
      }
    }
    for (const c of naoSaiu) if (!saiu.has(c)) await devolver(base, H, i.endpoint, c);
    if (expirou) {
      expirados++;
      await fetch(`${base}/rest/v1/inscricoes?endpoint=eq.${encodeURIComponent(i.endpoint)}`, { method: 'DELETE', headers: H, signal: AbortSignal.timeout(15000) }).catch(() => {});
    }
  }

  console.log(`Avisos: ${enviados} enviados, ${expirados} inscrições expiradas removidas, ${falhas} falhas, ${semReserva} sem reserva.`);
  return { enviados, expirados, falhas, semReserva };
}
