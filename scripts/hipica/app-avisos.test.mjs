// Testes de quando o app fala com o banco dos avisos. Usa o código de verdade do index.html.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const html = await fs.readFile(new URL('../../index.html', import.meta.url), 'utf8');
const pegar = (re, oque) => { const m = html.match(re); assert.ok(m, `não achei ${oque} no index.html`); return m[0]; };
const CODIGO = [
  pegar(/^const LOCAL = .*$/m, 'a constante LOCAL'),
  ...['iniciarPush', 'rpc', 'salvarInscricao'].map(n => pegar(new RegExp(`^(async )?function ${n}\\([\\s\\S]*?^}$`, 'm'), n)),
].join('\n');

// Abre o app nesse endereço, num aparelho que já tinha os avisos ativados
async function abrir(endereco) {
  const { hostname, protocol } = new URL(endereco), pedidos = [];
  const sub = { endpoint: 'x', toJSON: () => ({ endpoint: 'x', keys: { p256dh: 'p', auth: 'a' } }) };
  const ctx = vm.createContext({
    location: { hostname, protocol }, window: { PushManager: 1, Notification: 1 }, Notification: { permission: 'granted' },
    navigator: { userAgent: '', serviceWorker: { register: async () => ({ pushManager: { getSubscription: async () => sub } }) } },
    ehIOS: false, naTelaDeInicio: () => false, render() {}, relerListas() {}, seguindo: [], salvos: [], avisos: {},
    PUSH: { url: 'https://banco.test', chave: 'x' }, push: { estado: 'verificando' },
    fetch: async url => { pedidos.push(url); return { ok: true }; },
  });
  await vm.runInContext(`${CODIGO}\niniciarPush()`, ctx);
  await new Promise(r => setImmediate(r));
  return { pedidos, estado: ctx.push.estado };
}

test('no endereço publicado, a inscrição vai para o banco', async () => {
  const r = await abrir('https://esthevamgdevs.github.io/Prototipo-Hipismo/');
  assert.equal(r.estado, 'ativo');
  assert.deepEqual(r.pedidos, ['https://banco.test/rest/v1/rpc/salvar_inscricao']);
});

test('aberto no computador de quem desenvolve, nada vai para o banco de verdade', async () => {
  for (const e of ['http://localhost:8080/', 'http://127.0.0.1:5500/', 'http://[::1]:80/', 'file:///Users/x/index.html']) {
    const r = await abrir(e);
    assert.deepEqual(r.pedidos, [], e);
    assert.equal(r.estado, 'local', e);
  }
});

// O app guarda quem a pessoa segue por um código feito do nome, e o coletor procura pelo mesmo código. A
// regra está escrita em mais de um arquivo; se uma mudar sozinha, os avisos param sem erro nenhum.
test('app e coletor transformam o nome no mesmo código', async () => {
  const regras = [];
  for (const f of ['../../index.html', 'avisos.mjs', 'menores.mjs', 'estatisticas.mjs']) {
    const m = (await fs.readFile(new URL(f, import.meta.url), 'utf8')).match(/const chave = (s => [\s\S]*?;)\r?\n/);
    assert.ok(m, `não achei a regra em ${f}`);
    regras.push([f, vm.runInNewContext(`(${m[1].slice(0, -1)})`)]);
  }
  for (const nome of ['JOSÉ D’ÁVILA NETO', "Ana  d'Angelo", 'ÇÃO Ñandú 2', 'PEDRO-HENRIQUE (SP)', ' a.b_c ', 'ÜBER Ø'])
    for (const [f, regra] of regras) assert.equal(regra(nome), regras[0][1](nome), `${f}: ${nome}`);
});
