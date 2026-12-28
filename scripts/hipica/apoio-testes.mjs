// Banco e celulares de mentira para os testes dos avisos. Nada aqui fala com a internet.
import { mock } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  SUPABASE_URL: 'https://banco.test', SUPABASE_SECRET_KEY: 'chave-de-teste',
  VAPID_PUBLIC_KEY: 'publica', VAPID_PRIVATE_KEY: 'privada', VAPID_SUBJECT: 'mailto:teste@exemplo.test',
});

const pausa = () => new Promise(r => setImmediate(r));
export const ANA = 'https://push.test/ana', BIA = 'https://push.test/bia';
export const pessoa = (endpoint, nomes, torneios = [], avisos = {}) => ({ endpoint, p256dh: 'p', auth: 'a', torneios, avisos, seguindo: nomes.map(k => ({ tipo: 'cavaleiros', k })) });

// Imita o Supabase: a tabela "enviados" tem a regra única (endpoint, chave), aplicada numa operação só.
export function banco(inscricoes, { recusar = false } = {}) {
  const pessoas = [...inscricoes], registro = new Set();
  const resposta = (status, corpo) => ({ ok: status < 300, status, json: async () => corpo, text: async () => JSON.stringify(corpo) });
  mock.method(globalThis, 'fetch', async (endereco, { method = 'GET', headers = {}, body } = {}) => {
    await pausa();
    const url = new URL(endereco), tabela = url.pathname.split('/').pop(), filtro = n => url.searchParams.get(n)?.replace(/^eq\./, '');
    const linhas = [...registro].map(x => JSON.parse(x));
    if (method === 'GET') return resposta(200, tabela === 'inscricoes' ? [...pessoas] : linhas.map(([endpoint, chave]) => ({ endpoint, chave })));
    if (method === 'DELETE' && tabela === 'inscricoes') { pessoas.splice(pessoas.findIndex(p => p.endpoint === filtro('endpoint')), 1); return resposta(204); }
    if (method === 'DELETE') { registro.delete(JSON.stringify([filtro('endpoint'), filtro('chave')])); return resposta(204); }
    if (recusar) return resposta(400, { message: 'recusado' });
    assert.equal(url.searchParams.get('on_conflict'), 'endpoint,chave');
    assert.match(headers.Prefer, /resolution=ignore-duplicates/);
    const novas = JSON.parse(body).filter(l => {
      const id = JSON.stringify([l.endpoint, l.chave]);
      return !registro.has(id) && registro.add(id);
    });
    return resposta(201, novas);
  });
  return { pessoas, registro };
}

export function celulares(aoEnviar = () => {}) {
  const recebidos = [];
  return { recebidos, enviar: async (assinatura, corpo) => { await pausa(); await aoEnviar(assinatura); recebidos.push([assinatura.endpoint, JSON.parse(corpo).titulo]); } };
}
