// Testes da lista de novidades. Para rodar: node --test "scripts/hipica/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guardarNovidades, novidadesParaAviso } from './novidades.mjs';

const T0 = new Date('2027-03-11T12:00:00Z'), depois = min => new Date(+T0 + min * 60e3);
const torneio = (id, ...provas) => ({ id, provas: provas.map(([pid, res]) => ({ id: pid, ...(res && { res: true }) })) });
const ids = n => [n.resultados.map(x => x.p.id), n.programacoes.map(t => t.id)];

test('resultado que acabou de sair entra na lista', () => {
  const atual = [torneio(1, [10, true], [11])];
  const lista = guardarNovidades([], [torneio(1, [10], [11])], atual, T0);
  assert.deepEqual(ids(novidadesParaAviso(lista, atual, T0)), [[10], []]);
});

test('o mesmo resultado continua na lista nas rodadas seguintes, sem repetir', () => {
  const atual = [torneio(1, [10, true])];
  let lista = guardarNovidades([], [torneio(1, [10])], atual, T0);
  lista = guardarNovidades(lista, atual, atual, depois(10));
  lista = guardarNovidades(lista, atual, atual, depois(20));
  assert.equal(lista.length, 1);
  assert.deepEqual(ids(novidadesParaAviso(lista, atual, depois(20))), [[10], []]);
});

test('resultado que some e volta não ganha mais 2 horas', () => {
  const sem = [torneio(1, [10])], com = [torneio(1, [10, true])];
  let lista = guardarNovidades([], sem, com, T0);
  lista = guardarNovidades(lista, com, sem, depois(50));
  lista = guardarNovidades(lista, sem, com, depois(60));
  assert.deepEqual(lista, [{ t: 1, p: 10, em: T0.toISOString() }]);
});

test('depois de 2 horas a novidade sai da lista', () => {
  const atual = [torneio(1, [10, true])];
  const lista = guardarNovidades([], [torneio(1, [10])], atual, T0);
  assert.equal(novidadesParaAviso(lista, atual, depois(119)).resultados.length, 1);
  assert.equal(novidadesParaAviso(lista, atual, depois(121)).resultados.length, 0);
  assert.deepEqual(guardarNovidades(lista, atual, atual, depois(121)), []);
});

test('programação publicada entra; torneio nunca visto antes não conta como programação', () => {
  const atual = [torneio(1, [10]), torneio(2, [20])];
  const lista = guardarNovidades([], [torneio(1)], atual, T0);
  assert.deepEqual(ids(novidadesParaAviso(lista, atual, T0)), [[], [1]]);
});

test('resultado retirado do ar pela federação não vira aviso', () => {
  const lista = guardarNovidades([], [torneio(1, [10])], [torneio(1, [10, true])], T0);
  assert.equal(novidadesParaAviso(lista, [torneio(1, [10])], depois(10)).resultados.length, 0);
  assert.equal(novidadesParaAviso(lista, [], depois(10)).resultados.length, 0);
});

test('primeira rodada, sem lista guardada nem índice antigo, não quebra', () => {
  assert.deepEqual(guardarNovidades(undefined, undefined, [torneio(1)], T0), []);
  assert.deepEqual(ids(novidadesParaAviso(undefined, [torneio(1)], T0)), [[], []]);
});

test('a lista guardada só tem números e horário, nunca nomes', () => {
  const atual = [{ ...torneio(1, [10, true]), nome: 'COPA' }];
  assert.deepEqual(guardarNovidades([], [torneio(1, [10])], atual, T0), [{ t: 1, p: 10, em: T0.toISOString() }]);
});
