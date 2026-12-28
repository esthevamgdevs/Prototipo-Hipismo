// Salta · passo de avisos do GitHub Actions
// Roda DEPOIS que a coleta já salvou os dados no repositório. Lê a lista de novidades das últimas
// 2 horas (novidades.mjs) e envia os avisos que ainda não saíram.
// Uma falha ou demora aqui nunca afeta os dados, e a rodada seguinte tenta de novo.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { enviarAvisos } from './avisos.mjs';
import { conferirSegredos } from './conferir-segredos.mjs';
import { novidadesParaAviso } from './novidades.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const SAIDA = path.resolve(DIR, process.env.SAIDA || '../../data/hipica');

const ler = async arq => JSON.parse(await fs.readFile(path.join(SAIDA, arq), 'utf8'));

async function main() {
  // antes de olhar as novidades: chave errada tem que aparecer hoje, não no dia do torneio
  const problemas = await conferirSegredos(process.env, await fs.readFile(path.resolve(DIR, '../../index.html'), 'utf8'));
  if (problemas.length) {
    for (const p of problemas) console.error(`::error::Avisos: ${p}`);
    process.exitCode = 1;
    return;
  }
  const { torneios } = await ler('index.json'), { novidades } = await ler('estado.json');
  const r = await enviarAvisos({ saida: SAIDA, ...novidadesParaAviso(novidades, torneios, new Date()) });
  console.log('Avisos: concluído.', JSON.stringify(r));
  if (r.semLeitura) {
    console.error('::error::Avisos: não deu para ler as inscrições no banco. A próxima rodada tenta de novo.');
    process.exitCode = 1;
  }
  if (r.semReserva) {
    console.error(`::error::Avisos: o banco recusou a reserva de ${r.semReserva} pessoa(s), que ficaram sem aviso. A próxima rodada tenta de novo.`);
    process.exitCode = 1;
  }
}

main().catch(e => { console.error('Avisos: erro inesperado,', e.message); process.exitCode = 1; });
