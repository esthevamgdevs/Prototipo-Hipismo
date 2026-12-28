// O passo de avisos do GitHub inteiro: o programa de verdade, num processo separado, com banco de mentira.
// Precisa das dependências instaladas (npm ci). Todos os nomes são inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const min = n => new Date(Date.now() - n * 60e3).toISOString();

// index.html e dados de mentira numa pasta temporária, com os programas de verdade ao lado
async function cenario({ em }) {
  const raiz = await fs.mkdtemp(path.join(os.tmpdir(), 'salta-passo-')), hip = path.join(raiz, 'scripts/hipica'), dados = path.join(raiz, 'data/hipica');
  await fs.mkdir(hip, { recursive: true }); await fs.mkdir(path.join(dados, 't'), { recursive: true });
  for (const f of await fs.readdir(DIR)) if (f.endsWith('.mjs')) await fs.copyFile(path.join(DIR, f), path.join(hip, f));
  await fs.symlink(path.join(DIR, 'node_modules'), path.join(hip, 'node_modules'));
  const par = crypto.createECDH('prime256v1'); par.generateKeys();
  const publica = par.getPublicKey('base64url');
  await fs.writeFile(path.join(raiz, 'index.html'), publica);
  await fs.writeFile(path.join(dados, 'index.json'), JSON.stringify({ torneios: [{ id: 1, nome: 'TORNEIO', provas: [{ id: 10, numero: '1', nome: 'Aberta', altura: 1.2, res: true }] }] }));
  await fs.writeFile(path.join(dados, 'estado.json'), JSON.stringify({ novidades: [{ t: 1, p: 10, em }] }));
  await fs.writeFile(path.join(dados, 't/1.json'), JSON.stringify({ provas: { 10: [{ p: 1, c: 'FULANA TESTE', h: 'CAVALO' }] } }));
  return { hip, chaves: { VAPID_PUBLIC_KEY: publica, VAPID_PRIVATE_KEY: par.getPrivateKey('base64url') } };
}
// Roda o programa com um banco de mentira no lugar da internet, carregado antes dele
async function rodar({ hip, chaves }, status = 200) {
  const falso = path.join(hip, 'banco-falso.mjs');
  await fs.writeFile(falso, `globalThis.fetch = async () => new Response('[]', { status: ${status} });`);
  const env = { PATH: process.env.PATH, ...chaves, VAPID_SUBJECT: 'mailto:a@b.test', SUPABASE_SECRET_KEY: 'x', SUPABASE_URL: 'https://banco.test' };
  return new Promise(ok => execFile('node', ['--import', falso, 'enviar-avisos.mjs'], { cwd: hip, env }, (e, out, err) => ok({ codigo: e?.code ?? 0, texto: out + err })));
}

test('novidade de rodada anterior, ainda na janela, é tentada de novo', async () => {
  const r = await rodar(await cenario({ em: min(30) }));
  assert.equal(r.codigo, 0, r.texto);
  assert.match(r.texto, /ninguém inscrito/);   // chegou a procurar quem avisar
});

test('novidade velha não procura ninguém', async () => {
  const r = await rodar(await cenario({ em: min(180) }));
  assert.equal(r.codigo, 0, r.texto);
  assert.match(r.texto, /nenhuma novidade/);
});

test('banco fora do ar com novidade para avisar: o passo termina com erro', async () => {
  const r = await rodar(await cenario({ em: min(5) }), 503);
  assert.equal(r.codigo, 1, r.texto);
  assert.match(r.texto, /::error::.*inscrições/);
});

test('banco fora do ar sem nada para avisar não é erro', async () => {
  const r = await rodar(await cenario({ em: min(180) }), 503);
  assert.equal(r.codigo, 0, r.texto);
});
