// Testes das listas guardadas no aparelho (quem a pessoa segue, torneios salvos, avisos), com o app
// aberto em duas abas. Usa o código de verdade do index.html. Todos os nomes são inventados.
// Para rodar: node --test "scripts/hipica/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const html = await fs.readFile(new URL('../../index.html', import.meta.url), 'utf8');
// Do "function nome(" até a chave que fecha no começo da linha
const funcao = nome => {
  const achado = html.match(new RegExp(`^function ${nome}\\([\\s\\S]*?^}$`, 'm'));
  assert.ok(achado, `não achei a função ${nome} no index.html`);
  return achado[0];
};
const trecho = (de, ate) => {
  const i = html.indexOf(de), j = html.indexOf(ate, i);
  assert.ok(i >= 0 && j > i, `não achei o trecho "${de}" no index.html`);
  return html.slice(i, j);
};
const CODIGO = [
  trecho('const guarda = {', '// O que fica escondido'),
  trecho("let salvos = guarda.ler(", "let vistos = guarda.ler("),
  trecho('const estaSeguindo =', '\n'),
  ...['relerListas', 'alternarTorneio', 'alternarAviso', 'seguir', 'salvarInscricao'].map(funcao),
].join('\n');

const aparelho = () => {
  const dados = new Map();
  return { getItem: k => dados.get(k) ?? null, setItem: (k, v) => dados.set(k, String(v)) };
};
function aba(localStorage) {
  const enviado = [];
  const ctx = vm.createContext({
    localStorage, navigator: { userAgent: '' }, ehIOS: false, enviado,
    push: { sub: { toJSON: () => ({ endpoint: 'x', keys: { p256dh: 'p', auth: 'a' } }) } },
    rpc: async (_, corpo) => { enviado.push(JSON.parse(JSON.stringify(corpo))); },
    sincronizarAvisos() {}, render() {}, talvezPedirAvisos() {}, document: { getElementById: () => null },
  });
  vm.runInContext(CODIGO, ctx);
  return { faz: codigo => vm.runInContext(codigo, ctx), enviado };
}
const gravado = (ap, k) => JSON.parse(ap.getItem(k));
const seguidos = ap => gravado(ap, 'pista-seguindo').map(s => s.k);

test('seguir em duas abas guarda as duas pessoas', () => {
  const ap = aparelho(), a = aba(ap), b = aba(ap);
  a.faz("seguir('cavaleiros', 'FULANA', 'Fulana')");
  b.faz("seguir('cavaleiros', 'BELTRANA', 'Beltrana')");
  assert.deepEqual(seguidos(ap), ['FULANA', 'BELTRANA']);
});

test('deixar de seguir numa aba não traz a pessoa de volta pela outra', () => {
  const ap = aparelho();
  aba(ap).faz("seguir('cavaleiros', 'FULANA', 'Fulana')");
  const a = aba(ap), b = aba(ap);
  a.faz("seguir('cavaleiros', 'FULANA', 'Fulana')");
  b.faz("seguir('cavalos', 'CAVALO', 'Cavalo')");
  assert.deepEqual(seguidos(ap), ['CAVALO']);
});

test('tocar em Seguir nas duas abas para a mesma pessoa: fica seguindo, uma vez só', () => {
  const ap = aparelho(), a = aba(ap), b = aba(ap);
  a.faz("seguir('cavaleiros', 'FULANA', 'Fulana')");
  b.faz("seguir('cavaleiros', 'FULANA', 'Fulana')");
  assert.deepEqual(seguidos(ap), ['FULANA']);
});

test('torneios salvos em duas abas ficam os dois', () => {
  const ap = aparelho(), a = aba(ap), b = aba(ap);
  a.faz('alternarTorneio(1)');
  b.faz('alternarTorneio(2)');
  assert.deepEqual(gravado(ap, 'pista-salvos'), [1, 2]);
  a.faz('alternarTorneio(1)');
  assert.deepEqual(gravado(ap, 'pista-salvos'), [2]);
});

test('desligar um tipo de aviso em cada aba desliga os dois', () => {
  const ap = aparelho(), a = aba(ap), b = aba(ap);
  a.faz("alternarAviso('podio')");
  b.faz("alternarAviso('programa')");
  assert.deepEqual(gravado(ap, 'pista-avisos'), { podio: false, programa: false, aovivo: false });
});

test('o servidor recebe a lista completa, mesmo enviada pela aba desatualizada', async () => {
  const ap = aparelho(), a = aba(ap), b = aba(ap);
  a.faz("seguir('cavaleiros', 'FULANA', 'Fulana')");
  await b.faz('salvarInscricao()');
  assert.deepEqual(b.enviado[0].p_seguindo.map(s => s.k), ['FULANA']);
});

test('aparelho que não deixa gravar: a lista continua valendo na aba aberta', () => {
  const recusa = () => { throw new Error('sem acesso'); };
  const a = aba({ getItem: recusa, setItem: recusa });
  a.faz("seguir('cavaleiros', 'FULANA', 'Fulana')");
  a.faz("seguir('cavaleiros', 'BELTRANA', 'Beltrana')");
  assert.equal(a.faz('seguindo.length'), 2);
});
