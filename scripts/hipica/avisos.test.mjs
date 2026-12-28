// Testes do envio de avisos, com banco e serviço de push de mentira. Todos os nomes são inventados.
// Para rodar: node --test "scripts/hipica/*.test.mjs"
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ANA, BIA, banco, celulares, pessoa } from './apoio-testes.mjs';
import { enviarAvisos } from './avisos.mjs';

beforeEach(() => { for (const f of ['log', 'warn', 'error']) mock.method(console, f, () => {}); });

// Um torneio em que cada nome venceu uma prova, com resultado saído agora
async function rodada(nomes) {
  const saida = await fs.mkdtemp(path.join(os.tmpdir(), 'salta-avisos-'));
  await fs.mkdir(path.join(saida, 't'));
  await fs.writeFile(path.join(saida, 't', '1.json'), JSON.stringify({ provas: Object.fromEntries(nomes.map((c, i) => [i + 1, [{ p: 1, c, h: `CAVALO ${i + 1}` }]])) }));
  const t = { id: 1, nome: 'TORNEIO', provas: nomes.map((_, i) => ({ id: i + 1, numero: String(i + 1), nome: 'Aberta', altura: 1.2, res: true })) };
  return { saida, resultados: t.provas.map(p => ({ t, p })), programacoes: [] };
}

test('quem segue recebe um aviso, quem não segue não recebe', async () => {
  banco([pessoa(ANA, ['FULANA TESTE']), pessoa(BIA, ['OUTRA PESSOA'])]);
  const { recebidos, enviar } = celulares();
  await enviarAvisos({ ...await rodada(['FULANA TESTE']), enviar });
  assert.deepEqual(recebidos, [[ANA, 'Vitória de quem você segue']]);
});

test('a mesma rodada repetida depois não avisa de novo', async () => {
  banco([pessoa(ANA, ['FULANA TESTE'])]);
  const { recebidos, enviar } = celulares(), r = await rodada(['FULANA TESTE']);
  await enviarAvisos({ ...r, enviar });
  await enviarAvisos({ ...r, enviar });
  assert.equal(recebidos.length, 1);
});

test('duas rodadas ao mesmo tempo enviam um aviso só', async () => {
  banco([pessoa(ANA, ['FULANA TESTE']), pessoa(BIA, ['FULANA TESTE'])]);
  const { recebidos, enviar } = celulares(), r = await rodada(['FULANA TESTE']);
  await Promise.all([enviarAvisos({ ...r, enviar }), enviarAvisos({ ...r, enviar })]);
  assert.deepEqual(recebidos.map(x => x[0]).sort(), [ANA, BIA]);
});

test('duas rodadas ao mesmo tempo com muitos avisos: um resumo só', async () => {
  const nomes = ['UM A', 'DOIS B', 'TRES C', 'QUATRO D', 'CINCO E', 'SEIS F'];
  const { registro } = banco([pessoa(ANA, nomes)]);
  const { recebidos, enviar } = celulares(), r = await rodada(nomes);
  await Promise.all([enviarAvisos({ ...r, enviar }), enviarAvisos({ ...r, enviar })]);
  assert.equal(recebidos.length, 4);
  assert.equal(recebidos.filter(x => x[1] === 'Mais novidades no Salta').length, 1);
  assert.equal(registro.size, 6);   // os do resumo contam como vistos
});

test('aviso que falhou no envio não fica marcado como enviado', async () => {
  const { registro } = banco([pessoa(ANA, ['FULANA TESTE'])]);
  let foraDoAr = true;
  const { recebidos, enviar } = celulares(() => { if (foraDoAr) throw Object.assign(new Error('fora do ar'), { statusCode: 503 }); });
  const r = await rodada(['FULANA TESTE']);
  assert.equal((await enviarAvisos({ ...r, enviar })).falhas, 1);
  assert.equal(registro.size, 0);
  foraDoAr = false;
  await enviarAvisos({ ...r, enviar });
  assert.equal(recebidos.length, 1);
});

test('banco recusando a reserva: não envia nada e conta o problema', async () => {
  banco([pessoa(ANA, ['FULANA TESTE'])], { recusar: true });
  const { recebidos, enviar } = celulares();
  const r = await enviarAvisos({ ...await rodada(['FULANA TESTE']), enviar });
  assert.equal(recebidos.length, 0);
  assert.equal(r.semReserva, 1);
});

test('aparelho que não existe mais sai da lista', async () => {
  const { pessoas } = banco([pessoa(ANA, ['FULANA TESTE']), pessoa(BIA, ['FULANA TESTE'])]);
  const { recebidos, enviar } = celulares(a => { if (a.endpoint === ANA) throw Object.assign(new Error('sumiu'), { statusCode: 410 }); });
  await enviarAvisos({ ...await rodada(['FULANA TESTE']), enviar });
  assert.deepEqual(pessoas.map(p => p.endpoint), [BIA]);
  assert.deepEqual(recebidos.map(x => x[0]), [BIA]);
});

test('resumo que falhou no envio não fica marcado como enviado', async () => {
  const nomes = ['UM A', 'DOIS B', 'TRES C', 'QUATRO D', 'CINCO E', 'SEIS F'];
  const { registro } = banco([pessoa(ANA, nomes)]);
  let n = 0;
  const { recebidos, enviar } = celulares(() => { if (++n === 4) throw Object.assign(new Error('fora do ar'), { statusCode: 503 }); });
  const r = await rodada(nomes);
  await enviarAvisos({ ...r, enviar });
  assert.equal(registro.size, 3);
  await enviarAvisos({ ...r, enviar });   // a rodada seguinte manda os 3 que ficaram no resumo
  assert.equal(recebidos.length, 6);
  assert.equal(registro.size, 6);
});

test('banco fora do ar na leitura: não envia e conta o problema, em vez de parecer que deu certo', async () => {
  mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 503 }));
  const { recebidos, enviar } = celulares();
  const r = await enviarAvisos({ ...await rodada(['FULANA TESTE']), enviar });
  assert.equal(recebidos.length, 0);
  assert.equal(r.semLeitura, true);
});
