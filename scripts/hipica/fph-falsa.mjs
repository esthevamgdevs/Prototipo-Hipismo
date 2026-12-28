// Uma FPH de mentira para os testes da coleta. É carregada antes do coletar.mjs (node --import) e troca a
// internet inteira: o que não for daqui responde 404. Todos os nomes são inventados.
// O roteiro da rodada vem do arquivo apontado por FPH_FALSA.
import fs from 'node:fs';

const { robots = '', provas, foraDoAr = [] } = JSON.parse(fs.readFileSync(process.env.FPH_FALSA, 'utf8'));
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const dma = d => { const [a, m, dia] = d.split('-'); return `${dia}/${MES[m - 1]}/${a}`; };
const dm = d => dma(d).slice(0, 6);
const dias = provas.map(p => p.dia).sort();

const programa = () => `<html><head><meta property="og:title" content="FPH - COPA FICTICIA - LISTA DE PROVAS"></head><body>
<form><input type="hidden" name="__VIEWSTATE" value="abc"><a href="javascript:__doPostBack('ctl00$btnListInsc','')">Lista de Inscritos</a></form>
<h1>COPA FICTICIA</h1><p>SALTO</p><p>${dm(dias[0])} a ${dm(dias.at(-1))}</p><p>HIPICA INVENTADA</p><p>Em andamento</p>
${provas.map(p => `<h3>${dma(p.dia)}</h3><div>00:01 PR. ${p.numero} - ${p.nome} <a href="OrdemEntrada.aspx?ID=${p.id}">Ordem</a> <a href="Resultados.aspx?ID=${p.id}">Resultado</a></div>`).join('\n')}
</body></html>`;
const ordem = p => `<table>${p.conjuntos.map((x, i) => `<tr><td>${i + 1}</td><td><b>${x.c}</b><br>HIPICA INVENTADA</td>
<td><b>${x.h}</b><br>01/01/2015 | BH | ${x.criador || 'HARAS FICTICIO'} | DONO INVENTADO | PAI TESTE - MAE TESTE</td><td><b>${x.cat || ''}</b></td></tr>`).join('')}</table>`;
const resultado = p => p.semResultado ? '<table></table>' : `<table>${p.conjuntos.map((x, i) => `<tr><td>${i + 1}º</td><td><strong>${x.c}</strong><br>FEDERAÇÃO PAULISTA DE HIPISMO</td>
<td><strong>${x.h}</strong></td><td>-</td><td>0 (0+0) 4${i % 10},10</td></tr>`).join('')}</table>`;
const inscritos = () => provas.map(p => `<h3>PR. ${p.numero} - ${p.nome}</h3><table>${p.conjuntos.map(x =>
  `<tr><td>-</td><td><b>${x.c}</b></td><td><b>${x.h}</b></td><td><b>${x.cat || ''}</b></td></tr>`).join('')}</table>`).join('');

globalThis.fetch = async (endereco, { method = 'GET' } = {}) => {
  const url = new URL(endereco), id = +url.searchParams.get('ID'), p = provas.find(x => x.id === id);
  const pagina = html => new Response(html, { status: 200 }), nada = () => new Response('', { status: 404 });
  if (url.host !== 'fph.test' || foraDoAr.includes(url.pathname)) return nada();
  if (url.pathname === '/robots.txt') return pagina(robots);
  if (url.pathname === '/calendario/Default') return pagina('<a href="ListaProvas.aspx?ID=5001">COPA FICTICIA</a>');
  if (url.pathname === '/calendario/ListaProvas.aspx') return id !== 5001 ? nada() : pagina(method === 'POST' ? inscritos() : programa());
  if (url.pathname === '/calendario/OrdemEntrada.aspx' && p) return pagina(ordem(p));
  if (url.pathname === '/calendario/Resultados.aspx' && p) return pagina(resultado(p));
  return nada();
};
