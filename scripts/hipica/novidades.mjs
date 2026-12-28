// Salta · lista de novidades para os avisos
// Cada resultado ou programação nova fica 2 horas na lista, guardada no estado.json. Toda rodada tenta
// avisar de tudo que está nela: se o banco ou o serviço de avisos falhar, a rodada seguinte tenta de novo.
// Quem impede aviso repetido é a reserva no banco (avisos.mjs), não esta lista.
// A lista é pública, como o resto dos dados: só números de torneio e prova, nunca nomes.
const JANELA_MS = 2 * 60 * 60e3;

const id = n => `${n.t}:${n.p ?? ''}`;
const naJanela = (n, agora) => agora - new Date(n.em) <= JANELA_MS;

// Compara o índice de antes com o de agora e devolve a lista atualizada
export function guardarNovidades(lista = [], antes = [], atual, agora) {
  const conhecidos = new Map(antes.map(t => [t.id, t]));
  const nova = new Map(lista.filter(n => naJanela(n, agora)).map(n => [id(n), n]));
  const guardar = n => { if (!nova.has(id(n))) nova.set(id(n), { ...n, em: agora.toISOString() }); };
  for (const t of atual) {
    const a = conhecidos.get(t.id);
    for (const p of t.provas) if (p.id && p.res && !a?.provas.find(x => x.id === p.id)?.res) guardar({ t: t.id, p: p.id });
    // só avisa programação de torneio que já conhecíamos sem provas (evita avisar tudo na primeira coleta)
    if (a && !a.provas.length && t.provas.length) guardar({ t: t.id });
  }
  return [...nova.values()];
}

// Troca os números da lista pelos dados de agora. O que saiu do ar na FPH fica de fora.
export function novidadesParaAviso(lista = [], atual, agora) {
  const torneios = new Map(atual.map(t => [t.id, t]));
  const resultados = [], programacoes = [];
  for (const n of lista) {
    const t = torneios.get(n.t);
    if (!t || !naJanela(n, agora)) continue;
    if (n.p == null) { if (t.provas.length) programacoes.push(t); continue; }
    const p = t.provas.find(x => x.id === n.p && x.res);
    if (p) resultados.push({ t, p });
  }
  return { resultados, programacoes };
}
