// A coleta inteira, do site da FPH até os arquivos publicados: o coletar.mjs de verdade, num processo
// separado, contra uma FPH de mentira (fph-falsa.mjs). Todos os nomes são inventados.
// Este arquivo também roda no começo de cada coleta no GitHub: se um nome de menor for escapar, ela nem começa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const dia = n => { const d = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const plano = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

// Todas as categorias de menor e de Jovens Cavaleiros vistas na FPH em 2026
const PROTEGIDAS = ['MMR', 'MMR ASP - 0,40M', 'MMR PREL - 0,60M', 'MMR INTER - 0,80M', 'MMR PRINC - 0,90M', 'PMR', 'MR', 'PJR', 'JR',
  'JC', 'JCA', 'JCB', 'JCT', 'JC ASP - 0,40M', 'JC PREL - 0,60M', 'JC INTER - 0,80M', 'JC PRIN - 0,90M'];
const letra = i => String.fromCharCode(65 + i);
const PROTEGIDOS = PROTEGIDAS.map((cat, i) => ({ c: `${letra(i)}BELINA INVENTADA SOBRENOME${letra(i)}`, h: `CAVALO ${letra(i)}`, cat }));
const ADULTOS = [{ c: 'CARLA MONTADORA ADULTA', h: 'TROVAO', cat: 'SR' }, { c: 'DIEGO VETERANO TESTE', h: 'RELAMPAGO', cat: 'AMA' }];
const mista = (conjuntos, extra) => ({ id: 902, numero: '02', nome: '1,10 M - SR/JR/U25', dia: dia(-1), conjuntos, ...extra });

async function coletar(provas, { saida, segredo = 'segredo-so-de-teste-1234', ...roteiro } = {}) {
  const pasta = await fs.mkdtemp(path.join(os.tmpdir(), 'salta-coleta-'));
  saida ??= path.join(pasta, 'hipica');
  await fs.writeFile(path.join(pasta, 'roteiro.json'), JSON.stringify({ provas, ...roteiro }));
  const env = { PATH: process.env.PATH, FPH_FALSA: path.join(pasta, 'roteiro.json'), BASE_URL: 'https://fph.test', SAIDA: saida, BOLETIM: path.join(pasta, 'boletim.json'),
    CHAVE_MENORES: segredo, MODO: 'completo', INTERVALO_MS: '0', ID_INICIAL: '5001', JANELA_NOVOS: '0' };
  const r = await new Promise(ok => execFile('node', ['--import', path.join(DIR, 'fph-falsa.mjs'), path.join(DIR, 'coletar.mjs')], { env }, (e, out, err) => ok({ codigo: e?.code ?? 0, registro: out + err })));
  const arquivos = {};
  for (const f of await fs.readdir(saida, { recursive: true }).catch(() => [])) if (f.endsWith('.json')) arquivos[f] = await fs.readFile(path.join(saida, f), 'utf8');
  return { ...r, saida, arquivos, ler: f => JSON.parse(arquivos[f]) };
}
// Em quais arquivos (ou no registro da rodada, que também é público) um nome completo aparece
const ondeAparece = (r, nome) => Object.entries({ ...r.arquivos, 'registro da rodada': r.registro }).filter(([, texto]) => plano(texto).includes(plano(nome))).map(([f]) => f);

test('nenhuma categoria protegida publica nome completo, em nenhum arquivo', async () => {
  const todos = [...ADULTOS, ...PROTEGIDOS];
  const r = await coletar([mista(todos), { ...mista(todos), id: 904, numero: '04', dia: dia(1) }]);
  assert.equal(r.codigo, 0, r.registro);
  const { provas, ordem, inscritos } = r.ler('t/5001.json');
  for (const linhas of [provas['902'], ordem['902'], ordem['904'], inscritos['04']]) assert.equal(linhas.length, todos.length);   // foi tudo lido mesmo
  for (const x of PROTEGIDOS) assert.deepEqual(ondeAparece(r, x.c), [], `categoria ${x.cat}`);
});

test('adulto continua com o nome completo', async () => {
  const r = await coletar([mista([...ADULTOS, ...PROTEGIDOS])]);
  for (const x of ADULTOS) assert.ok(ondeAparece(r, x.c).includes('t/5001.json'), x.cat);
});

test('prova infantil sem categoria na ordem de entrada: abrevia pelo nome da prova', async () => {
  const r = await coletar([{ id: 901, numero: '01', nome: '0,80 M - MINI MIRIM', dia: dia(-1), conjuntos: [{ c: 'ZULMIRA FICTICIA SEMCATEGORIA', h: 'PONEI' }] }]);
  assert.equal(r.ler('t/5001.json').provas['901'][0].c, 'Zulmira Ficticia S.');
  assert.deepEqual(ondeAparece(r, 'ZULMIRA FICTICIA SEMCATEGORIA'), []);
});

test('prova só de categorias protegidas, com a categoria do atleta em branco: protege; adulto com categoria não', async () => {
  for (const cat of ['JCA', 'JCB', 'JCT', 'JC', 'JR', 'PJR/MR', 'JR/JC']) {
    const semCategoria = { c: 'VALENTIM INVENTADO EMBRANCO', h: 'FAISCA' }, adulto = { ...ADULTOS[0], cat: 'AMT' };
    const prova = { ...mista([semCategoria, adulto]), nome: `1,05 M - ${cat}` };
    const r = await coletar([prova, { ...prova, id: 904, numero: '04', dia: dia(1) }]);
    const { provas, ordem, inscritos } = r.ler('t/5001.json');
    for (const linhas of [provas['902'], ordem['902'], ordem['904'], inscritos['04']]) assert.deepEqual(linhas.map(l => l.c), ['Valentim Inventado E.', adulto.c], cat);
    assert.deepEqual(ondeAparece(r, semCategoria.c), [], cat);
  }
});

test('resultado de prova só de categorias protegidas, sem ordem de entrada publicada: protege', async () => {
  const x = { c: 'VALENTIM INVENTADO EMBRANCO', h: 'FAISCA' };
  const r = await coletar([{ ...mista([x]), nome: '1,05 M - JCB' }], { foraDoAr: ['/calendario/OrdemEntrada.aspx'] });
  assert.equal(r.ler('t/5001.json').provas['902'].length, 1);
  assert.deepEqual(ondeAparece(r, x.c), []);
});

test('lista de inscritos de prova só de categorias protegidas, antes de sair a ordem de entrada: protege', async () => {
  const x = { c: 'VALENTIM INVENTADO EMBRANCO', h: 'FAISCA' };
  const r = await coletar([{ ...mista([x]), nome: '1,05 M - JCB', dia: dia(1) }], { foraDoAr: ['/calendario/OrdemEntrada.aspx'] });
  assert.equal(r.ler('t/5001.json').inscritos['02'].length, 1);
  assert.deepEqual(ondeAparece(r, x.c), []);
});

test('prova que junta adultos e menores, sem a categoria do atleta: não dá para saber, fica como a FPH publica', async () => {
  const r = await coletar([mista([{ c: 'VALENTIM INVENTADO EMBRANCO', h: 'FAISCA' }])]);
  assert.equal(r.ler('t/5001.json').provas['902'][0].c, 'VALENTIM INVENTADO EMBRANCO');
});

test('quem já foi visto como menor continua protegido depois, sem categoria e com outro cavalo', async () => {
  const { saida, ler } = await coletar([mista([PROTEGIDOS[8], PROTEGIDOS[10]])]);
  const { menores, menoresJC, menoresFormato, menoresConferencia } = ler('estado.json');
  await fs.rm(saida, { recursive: true }); await fs.mkdir(saida);   // sobra só o registro, sem nenhum nome
  await fs.writeFile(path.join(saida, 'estado.json'), JSON.stringify({ menores, menoresJC, menoresFormato, menoresConferencia, ignorados: [], resultados: {} }));
  const r = await coletar([mista([{ c: PROTEGIDOS[8].c, h: 'CAVALO NOVO' }, { c: PROTEGIDOS[10].c, h: 'OUTRO CAVALO' }])], { saida });
  assert.equal(r.ler('t/5001.json').provas['902'].length, 2);
  for (const i of [8, 10]) assert.deepEqual(ondeAparece(r, PROTEGIDOS[i].c), []);
});

test('criador do cavalo que é o próprio atleta menor também sai abreviado', async () => {
  const menor = PROTEGIDOS[7];
  const r = await coletar([mista([menor, { ...ADULTOS[0], criador: menor.c }, { ...ADULTOS[1], criador: 'HARAS INVENTADO' }])]);
  assert.deepEqual(ondeAparece(r, menor.c), []);
  assert.ok(ondeAparece(r, 'HARAS INVENTADO').length);
});

test('sem a chave do registro de menores, a coleta para sem gravar nada', async () => {
  const r = await coletar([mista(ADULTOS)], { segredo: '' });
  assert.equal(r.codigo, 1);
  assert.deepEqual(r.arquivos, {});
});

test('robots.txt da FPH proibindo: para sem gravar nada', async () => {
  const r = await coletar([mista(ADULTOS)], { robots: 'User-agent: *\nDisallow: /calendario' });
  assert.equal(r.codigo, 1);
  assert.deepEqual(r.arquivos, {});
});

test('resultado que saiu entre duas rodadas vira novidade para os avisos', async () => {
  const antes = await coletar([mista(ADULTOS, { semResultado: true })]);
  assert.deepEqual(antes.ler('estado.json').novidades, []);
  const r = await coletar([mista(ADULTOS)], { saida: antes.saida });
  assert.deepEqual(r.ler('estado.json').novidades.map(({ t, p }) => ({ t, p })), [{ t: 5001, p: 902 }]);
});

test('página de resultado fora do ar não apaga o que já estava gravado', async () => {
  for (const falha of [{ foraDoAr: ['/calendario/Resultados.aspx', '/calendario/ListaProvas.aspx'] }, { resultadoVazio: true }]) {
    const { saida, ler } = await coletar([mista(ADULTOS)]), estado = ler('estado.json');
    estado.resultados['902'] = `${dia(-1)}T00:00:00Z`;   // faz a coleta querer reler a prova
    await fs.writeFile(path.join(saida, 'estado.json'), JSON.stringify(estado));
    const r = await coletar([mista(ADULTOS, { semResultado: falha.resultadoVazio })], { saida, ...falha });
    assert.equal(r.codigo, 0, r.registro);
    assert.equal(r.ler('t/5001.json').provas['902'].length, 2);
    assert.equal(r.ler('index.json').torneios[0].provas[0].res, true);
  }
});
