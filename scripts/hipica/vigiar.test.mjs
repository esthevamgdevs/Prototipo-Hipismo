// O vigia de verdade, num processo separado, com um GitHub de mentira.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));

async function vigiar(resultados, abertos = []) {
  const pasta = await fs.mkdtemp(path.join(os.tmpdir(), 'salta-vigia-')), pedidos = path.join(pasta, 'pedidos.txt');
  await fs.writeFile(pedidos, '');
  await fs.writeFile(path.join(pasta, 'boletim.json'), JSON.stringify({ terminou: true, torneiosAntes: 10, torneiosDepois: 10, percursosAntes: 9, percursosDepois: 9 }));
  await fs.writeFile(path.join(pasta, 'github.mjs'), `import fs from 'node:fs';
    globalThis.fetch = async (url, { method, body }) => {
      if (method !== 'GET') fs.appendFileSync(${JSON.stringify(pedidos)}, JSON.stringify({ method, caminho: new URL(url).pathname, corpo: JSON.parse(body) }) + '\\n');
      return new Response(JSON.stringify(method === 'GET' ? ${JSON.stringify(abertos)} : { number: 7 }), { status: 200 });
    };`);
  const env = { PATH: process.env.PATH, BOLETIM: path.join(pasta, 'boletim.json'), GITHUB_TOKEN: 'x', GITHUB_REPOSITORY: 'dono/repo', RESULTADO_COLETA: 'success', RESULTADO_SALVAR: 'success', ...resultados };
  const codigo = await new Promise(ok => execFile('node', ['--import', path.join(pasta, 'github.mjs'), path.join(DIR, 'vigiar.mjs')], { env }, e => ok(e?.code ?? 0)));
  const linhas = (await fs.readFile(pedidos, 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l));
  return { codigo, abriu: linhas.filter(l => l.method === 'POST' && l.caminho.endsWith('/issues')).map(l => l.corpo.body.match(/salta-alerta:([a-z-]+)/)[1]), fechou: linhas.filter(l => l.corpo.state === 'closed').length };
}

test('tudo certo não abre nenhum aviso', async () => {
  assert.deepEqual(await vigiar({ RESULTADO_AVISOS: 'success' }), { codigo: 0, abriu: [], fechou: 0 });
});

test('falha no envio dos avisos abre um aviso', async () => {
  assert.deepEqual((await vigiar({ RESULTADO_AVISOS: 'failure' })).abriu, ['avisos-falharam']);
});

test('o aviso se fecha quando o envio volta ao normal, mas não quando o envio nem rodou', async () => {
  const aberto = [{ number: 7, body: '<!-- salta-alerta:avisos-falharam -->', updated_at: '2026-01-01T00:00:00Z' }];
  assert.equal((await vigiar({ RESULTADO_AVISOS: 'success' }, aberto)).fechou, 1);
  assert.equal((await vigiar({ RESULTADO_AVISOS: 'skipped' }, aberto)).fechou, 0);
});

test('coleta barrada pelos testes de proteção abre um aviso', async () => {
  assert.deepEqual((await vigiar({ RESULTADO_COLETA: 'skipped', RESULTADO_SALVAR: 'skipped', RESULTADO_AVISOS: 'skipped' })).abriu, ['coleta-quebrou']);
});
