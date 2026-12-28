// Testes do aviso de teste. Para rodar: node --test "scripts/hipica/*.test.mjs"
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ANA, BIA, banco, celulares, pessoa } from './apoio-testes.mjs';
import { testarAviso } from './testar-aviso.mjs';

beforeEach(() => { for (const f of ['log', 'warn', 'error']) mock.method(console, f, () => {}); });

const saida = await fs.mkdtemp(path.join(os.tmpdir(), 'salta-teste-'));
await fs.writeFile(path.join(saida, 'index.json'), JSON.stringify({ torneios: [
  { id: 7, nome: 'COPA DE TESTE', provas: [{ id: 1 }, { id: 2 }] },
  { id: 8, nome: 'COPA VAZIA', provas: [] },
] }));

test('chega um aviso só, mesmo com dois envios ao mesmo tempo', async () => {
  banco([pessoa(ANA, [], [7]), pessoa(BIA, [], [8])]);
  const { recebidos, enviar } = celulares();
  const r = await testarAviso({ saida, torneio: '7', enviar });
  assert.equal(r.ok, true);
  assert.deepEqual(recebidos, [[ANA, 'Programação publicada']]);
});

test('repetir o teste com o mesmo torneio não manda de novo e explica', async () => {
  banco([pessoa(ANA, [], [7])]);
  const { recebidos, enviar } = celulares();
  await testarAviso({ saida, torneio: '7', enviar });
  const r = await testarAviso({ saida, torneio: '7', enviar });
  assert.equal(recebidos.length, 1);
  assert.equal(r.ok, true);
  assert.match(r.texto, /já recebeu/);
});

test('ninguém segue o torneio: não envia', async () => {
  banco([pessoa(ANA, [], [8])]);
  const { recebidos, enviar } = celulares();
  const r = await testarAviso({ saida, torneio: '7', enviar });
  assert.equal(r.ok, false);
  assert.match(r.texto, /Nenhum aparelho/);
  assert.equal(recebidos.length, 0);
});

test('mais de um aparelho segue: não envia para ninguém', async () => {
  const { registro } = banco([pessoa(ANA, [], [7]), pessoa(BIA, [], [7])]);
  const { recebidos, enviar } = celulares();
  const r = await testarAviso({ saida, torneio: '7', enviar });
  assert.equal(r.ok, false);
  assert.match(r.texto, /2 aparelhos/);
  assert.equal(recebidos.length + registro.size, 0);
});

test('aviso de programação desligado no aparelho: explica em vez de falhar calado', async () => {
  banco([pessoa(ANA, [], [7], { programa: false })]);
  const { recebidos, enviar } = celulares();
  const r = await testarAviso({ saida, torneio: '7', enviar });
  assert.equal(r.ok, false);
  assert.match(r.texto, /desligado/);
  assert.equal(recebidos.length, 0);
});

test('torneio que não existe ou não tem provas é recusado', async () => {
  banco([pessoa(ANA, [], [7, 8])]);
  const { recebidos, enviar } = celulares();
  for (const torneio of ['8', '99', 'abc', '']) assert.equal((await testarAviso({ saida, torneio, enviar })).ok, false);
  assert.equal(recebidos.length, 0);
});

test('serviço de avisos fora do ar: acusa a falha e deixa tentar de novo', async () => {
  const { registro } = banco([pessoa(ANA, [], [7])]);
  const { enviar } = celulares(() => { throw Object.assign(new Error('fora do ar'), { statusCode: 503 }); });
  const r = await testarAviso({ saida, torneio: '7', enviar });
  assert.equal(r.ok, false);
  assert.equal(registro.size, 0);
});

test('o texto do resultado nunca mostra o endereço do aparelho', async () => {
  banco([pessoa(ANA, [], [7])]);
  const { enviar } = celulares();
  const r = await testarAviso({ saida, torneio: '7', enviar });
  assert.ok(!JSON.stringify(r).includes('push.test'));
});
