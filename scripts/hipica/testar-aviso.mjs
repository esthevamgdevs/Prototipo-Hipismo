// Salta · aviso de teste no celular
// Manda um aviso de verdade para UM aparelho, pelo mesmo caminho dos avisos reais: lê a inscrição no
// Supabase, reserva o aviso no banco e envia pelo serviço de push.
//
// Como escolhe o aparelho: no app, a pessoa segue um torneio já encerrado, combinado para o teste.
// Só envia se exatamente UM aparelho seguir esse torneio; com nenhum ou mais de um, não envia nada.
//
// Faz dois envios ao mesmo tempo de propósito: tem que chegar um aviso só.
// Roda pelo botão "Run workflow" do "Testar aviso no celular", no GitHub Actions. Só escreve contagens.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { conexao, enviarAvisos, lerTudo } from './avisos.mjs';
import { conferirSegredos } from './conferir-segredos.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const nao = texto => ({ ok: false, texto });

export async function testarAviso({ saida, torneio, enviar }) {
  const { torneios } = JSON.parse(await fs.readFile(path.join(saida, 'index.json'), 'utf8'));
  const t = torneios.find(x => String(x.id) === String(torneio).trim());
  if (!t) return nao('Não achei esse torneio nos dados do Salta. Confira o número.');
  if (!t.provas.length) return nao('Esse torneio não tem provas publicadas. Escolha um já encerrado.');

  const { base, H } = conexao();
  const inscricoes = await lerTudo(`${base}/rest/v1/inscricoes?select=endpoint,torneios,avisos&order=endpoint`, H);
  const seguem = inscricoes.filter(i => (i.torneios || []).map(Number).includes(t.id));
  if (!seguem.length) return nao(`Nenhum aparelho com avisos ativados segue esse torneio (${inscricoes.length} com avisos ativados no total). No celular, ative os avisos e siga o torneio.`);
  if (seguem.length > 1) return nao(`${seguem.length} aparelhos seguem esse torneio. Nada foi enviado: escolha um que só o seu aparelho siga.`);
  if (seguem[0].avisos?.programa === false) return nao('O aviso de programação está desligado nesse aparelho. Ligue na tela Seguindo e tente de novo.');

  // Para o envio, é como se a programação desse torneio tivesse acabado de sair
  const rodada = () => enviarAvisos({ saida, resultados: [], programacoes: [t], enviar });
  const r = await Promise.all([rodada(), rodada()]);
  const soma = k => r.reduce((a, x) => a + (x[k] || 0), 0);

  if (soma('semReserva')) return nao('O banco recusou a reserva do aviso. Nada foi enviado.');
  if (soma('expirados')) return nao('O serviço de avisos disse que esse aparelho não existe mais. Desative e ative os avisos no celular.');
  if (soma('falhas')) return nao('O serviço de avisos recusou o envio. O teste pode ser repetido.');
  if (soma('enviados') > 1) return nao(`O aviso saiu ${soma('enviados')} vezes. Era para sair uma só.`);
  if (!soma('enviados')) return { ok: true, texto: 'Esse aparelho já recebeu o aviso desse torneio, e o banco não deixou repetir. Para um aviso novo, siga outro torneio encerrado.' };
  return { ok: true, texto: 'Um aviso enviado, mesmo com dois envios ao mesmo tempo. Olhe o celular.' };
}

async function main() {
  const problemas = await conferirSegredos(process.env, await fs.readFile(path.resolve(DIR, '../../index.html'), 'utf8'));
  if (!process.env.SUPABASE_SECRET_KEY) problemas.push('As chaves dos avisos não estão cadastradas neste repositório.');
  const r = problemas.length ? nao(problemas.join(' ')) : await testarAviso({ saida: path.resolve(DIR, '../../data/hipica'), torneio: process.env.TORNEIO });
  if (r.ok) return console.log(`::notice::${r.texto}`);
  console.error(`::error::${r.texto}`);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(e => { console.error('::error::Aviso de teste: erro inesperado,', e.message); process.exitCode = 1; });
