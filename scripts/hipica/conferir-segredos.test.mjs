// Testes da conferência das chaves dos avisos. Todas as chaves são geradas na hora, só para o teste.
// Para rodar: node --test "scripts/hipica/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createECDH } from 'node:crypto';
import { conferirSegredos } from './conferir-segredos.mjs';

function gerarPar() {
  const par = createECDH('prime256v1');
  const publica = par.generateKeys('base64url');
  return { publica, privada: par.getPrivateKey('base64url') };
}
const PAR = gerarPar(), OUTRO = gerarPar();
const certos = { SUPABASE_URL: 'https://exemplo.test', SUPABASE_SECRET_KEY: 'chave-de-teste', VAPID_PUBLIC_KEY: PAR.publica, VAPID_PRIVATE_KEY: PAR.privada, VAPID_SUBJECT: 'mailto:teste@exemplo.test' };
const app = `const CHAVE_AVISOS = "${PAR.publica}";`;
const responde = status => async () => ({ status });
const conferir = (mudancas = {}, { paginaDoApp = app, buscar = responde(200) } = {}) => conferirSegredos({ ...certos, ...mudancas }, paginaDoApp, buscar);

test('tudo certo não acusa nada', async () => {
  assert.deepEqual(await conferir(), []);
});

test('segredo faltando é acusado pelo nome', async () => {
  assert.deepEqual(await conferir({ VAPID_SUBJECT: '', SUPABASE_SECRET_KEY: undefined }), ['Falta cadastrar: SUPABASE_SECRET_KEY, VAPID_SUBJECT.']);
});

test('nenhum segredo cadastrado não é erro: é quem roda sem avisos', async () => {
  assert.deepEqual(await conferirSegredos({}, app, responde(200)), []);
});

test('chave privada de outro par é acusada', async () => {
  assert.deepEqual(await conferir({ VAPID_PRIVATE_KEY: OUTRO.privada }), ['VAPID_PRIVATE_KEY não faz par com a VAPID_PUBLIC_KEY.']);
});

test('chave privada estragada é acusada, sem derrubar a conferência', async () => {
  for (const ruim of ['colei errado', PAR.publica]) {
    assert.deepEqual(await conferir({ VAPID_PRIVATE_KEY: ruim }), ['VAPID_PRIVATE_KEY não faz par com a VAPID_PUBLIC_KEY.'], ruim);
  }
});

test('par certo, mas diferente do que o app usa, é acusado', async () => {
  assert.deepEqual(await conferir({ VAPID_PUBLIC_KEY: OUTRO.publica, VAPID_PRIVATE_KEY: OUTRO.privada }), ['VAPID_PUBLIC_KEY não é a mesma que está no app (index.html).']);
});

test('contato sem mailto: ou https:// é acusado', async () => {
  assert.deepEqual(await conferir({ VAPID_SUBJECT: 'teste@exemplo.test' }), ['VAPID_SUBJECT precisa começar com mailto: ou https://.']);
});

test('Supabase recusando a chave é acusado', async () => {
  for (const status of [401, 403]) {
    assert.deepEqual(await conferir({}, { buscar: responde(status) }), ['SUPABASE_SECRET_KEY foi recusada pelo Supabase.'], String(status));
  }
});

test('endereço do Supabase que não é endereço é acusado', async () => {
  assert.deepEqual(await conferir({ SUPABASE_URL: 'colei errado' }), ['SUPABASE_URL não é um endereço https.']);
});

test('Supabase fora do ar não é acusado como chave errada', async () => {
  assert.deepEqual(await conferir({}, { buscar: responde(503) }), []);
  assert.deepEqual(await conferir({}, { buscar: async () => { throw new Error('sem rede'); } }), []);
});

test('a chave do Supabase vai no cabeçalho, nunca no endereço', async () => {
  let pedido;
  await conferir({ SUPABASE_URL: 'https://exemplo.test/rest/v1/' }, { buscar: async (url, opcoes) => { pedido = { url, opcoes }; return { status: 200 }; } });
  assert.equal(pedido.url, 'https://exemplo.test/rest/v1/inscricoes?select=endpoint&limit=1');
  assert.equal(pedido.opcoes.headers.apikey, 'chave-de-teste');
});

test('nenhuma mensagem mostra o valor de uma chave', async () => {
  const problemas = await conferir({ VAPID_PRIVATE_KEY: OUTRO.privada, VAPID_SUBJECT: 'x', SUPABASE_URL: 'segredo-colado-no-lugar-errado' });
  assert.equal(problemas.length, 3);
  for (const valor of [OUTRO.privada, 'segredo-colado-no-lugar-errado', 'chave-de-teste']) assert.ok(!problemas.join(' ').includes(valor));
});
