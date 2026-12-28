// Testes do registro de atletas protegidos. Todos os nomes são inventados.
// Para rodar: node --test "scripts/hipica/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { criarCodigo, prepararRegistro, registrarAtleta, abreviarCriadores } from './menores.mjs';

const SEGREDO = 'segredo-de-teste-nada-real-1';
const OUTRO = 'segredo-de-teste-nada-real-2';
// o código usado até dezembro de 2026, sem chave
const codigoAntigo = nomeLimpo => createHash('sha256').update(nomeLimpo).digest('hex').slice(0, 16);

test('o mesmo nome, com ou sem acento e maiúsculas, gera o mesmo código', () => {
  const codigo = criarCodigo(SEGREDO);
  assert.equal(codigo('Zéfiro Inventado Araújo'), codigo('ZEFIRO  INVENTADO ARAUJO'));
});

test('o código tem 16 caracteres e não é o código antigo', () => {
  const novo = criarCodigo(SEGREDO)('Zefiro Inventado Araujo');
  assert.match(novo, /^[0-9a-f]{16}$/);
  assert.notEqual(novo, codigoAntigo('ZEFIRO INVENTADO ARAUJO'));
});

test('segredos diferentes geram códigos diferentes', () => {
  assert.notEqual(criarCodigo(SEGREDO)('Zefiro Inventado Araujo'), criarCodigo(OUTRO)('Zefiro Inventado Araujo'));
});

test('sem segredo, ou com segredo curto, dá erro', () => {
  for (const ruim of [undefined, '', 'curto', ' '.repeat(30)]) {
    assert.throws(() => criarCodigo(ruim), /CHAVE_MENORES ausente ou curta/);
  }
});

test('registro antigo é convertido e continua reconhecendo quem já era protegido', () => {
  const estado = { menores: [codigoAntigo('ZEFIRO INVENTADO ARAUJO')], menoresJC: [codigoAntigo('LUNARA FICTICIA PRADO')] };
  prepararRegistro(estado, SEGREDO);
  const codigo = criarCodigo(SEGREDO);
  assert.deepEqual(estado.menores, [codigo('Zéfiro Inventado Araújo')]);
  assert.deepEqual(estado.menoresJC, [codigo('Lunara Fictícia Prado')]);
});

test('preparar duas vezes dá o mesmo resultado que preparar uma', () => {
  const estado = { menores: [codigoAntigo('ZEFIRO INVENTADO ARAUJO')], menoresJC: [] };
  prepararRegistro(estado, SEGREDO);
  const depoisDaPrimeira = structuredClone(estado);
  prepararRegistro(estado, SEGREDO);
  assert.deepEqual(estado, depoisDaPrimeira);
});

test('registro convertido com uma chave recusa outra chave, em vez de deixar de proteger calado', () => {
  const estado = { menores: [codigoAntigo('ZEFIRO INVENTADO ARAUJO')] };
  prepararRegistro(estado, SEGREDO);
  const antes = structuredClone(estado);
  assert.throws(() => prepararRegistro(estado, OUTRO), /CHAVE_MENORES não é a mesma/);
  assert.deepEqual(estado, antes);
});

test('coletor novo, sem registro nenhum, começa vazio e sem erro', () => {
  const estado = {};
  prepararRegistro(estado, SEGREDO);
  assert.deepEqual([estado.menores, estado.menoresJC], [[], []]);
});

// quem entra no registro quando um atleta novo aparece
const registrar = (nome, categoria) => {
  const estado = { menores: [], menoresJC: [] };
  registrarAtleta(estado, n => `codigo de ${n}`, nome, categoria);
  return estado;
};

test('atleta de categoria de menor entra na lista de menores', () => {
  for (const categoria of ['MMR ASP - 0,40M', 'PJR', 'JR']) {
    assert.deepEqual(registrar('Zefiro Inventado', categoria), { menores: ['codigo de Zefiro Inventado'], menoresJC: [] }, categoria);
  }
});

test('Jovem Cavaleiro entra só na lista de JC', () => {
  assert.deepEqual(registrar('Lunara Ficticia', 'JC PREL - 0,60M'), { menores: [], menoresJC: ['codigo de Lunara Ficticia'] });
});

test('adulto e atleta sem categoria não entram em lista nenhuma', () => {
  for (const categoria of ['AM PREL - 0,60M', '', null, undefined]) {
    assert.deepEqual(registrar('Adulta Inventada', categoria), { menores: [], menoresJC: [] }, String(categoria));
  }
});

test('nome que já veio abreviado não entra no registro', () => {
  assert.deepEqual(registrar('Zefiro I.', 'MMR ASP - 0,40M'), { menores: [], menoresJC: [] });
});

test('criador protegido sai abreviado; os outros ficam como estavam', () => {
  const linhas = [{ criador: 'ZEFIRO INVENTADO ARAUJO' }, { criador: 'HARAS DO TESTE' }];
  const quantos = abreviarCriadores(linhas, nome => nome === 'ZEFIRO INVENTADO ARAUJO');
  assert.deepEqual(linhas, [{ criador: 'Zefiro Inventado A.' }, { criador: 'HARAS DO TESTE' }]);
  assert.equal(quantos, 1);
});

test('linha sem criador é ignorada', () => {
  const linhas = [{ h: 'CAVALO DE TESTE' }];
  assert.equal(abreviarCriadores(linhas, () => true), 0);
  assert.deepEqual(linhas, [{ h: 'CAVALO DE TESTE' }]);
});

test('criador que já está abreviado não conta como mudança', () => {
  const linhas = [{ criador: 'Zefiro Inventado A.' }];
  assert.equal(abreviarCriadores(linhas, () => true), 0);
});
