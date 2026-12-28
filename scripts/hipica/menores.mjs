// Salta · registro de atletas protegidos (menores e Jovens Cavaleiros)
// O repositório é público, então o registro em estado.json guarda só códigos, nunca nomes. Cada código
// depende de uma chave secreta (CHAVE_MENORES, nos segredos do GitHub): quem tem uma lista de nomes, mas
// não tem a chave, não consegue descobrir quem está no registro.
import { createHash, createHmac } from 'node:crypto';
import { abreviar, CAT_INFANTIL, CAT_MENOR_BASE, CAT_MENOR } from './estatisticas.mjs';

const TAMANHO_MINIMO = 20;   // o app Senhas do Mac gera 20 caracteres
const FORMATO = 2;           // 1 = código sem chave (até dezembro de 2026); 2 = código com chave

export const chave = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

// O código com chave é calculado sobre o código antigo. Por isso o registro antigo pode ser convertido
// sem que ninguém precise dos nomes.
const codigoSemChave = nome => createHash('sha256').update(chave(nome)).digest('hex').slice(0, 16);
function criarLacre(segredo) {
  if (String(segredo || '').trim().length < TAMANHO_MINIMO) throw new Error('CHAVE_MENORES ausente ou curta: a coleta para aqui para não publicar nome de menor.');
  return texto => createHmac('sha256', String(segredo).trim()).update(texto).digest('hex').slice(0, 16);
}

export function criarCodigo(segredo) {
  const lacrar = criarLacre(segredo);
  return nome => lacrar(codigoSemChave(nome));
}

// Converte o registro antigo na primeira vez e, nas seguintes, confere se a chave ainda é a mesma.
// Com a chave trocada nenhum código bateria e a proteção sumiria sem aviso; melhor parar.
export function prepararRegistro(estado, segredo) {
  const lacrar = criarLacre(segredo);
  const conferencia = lacrar('salta-conferencia');
  if (estado.menoresFormato === FORMATO) {
    if (estado.menoresConferencia !== conferencia) throw new Error('CHAVE_MENORES não é a mesma que gerou o registro: a coleta para aqui para não publicar nome de menor.');
    return;
  }
  for (const lista of ['menores', 'menoresJC']) estado[lista] = (estado[lista] || []).map(lacrar).sort();
  estado.menoresFormato = FORMATO;
  estado.menoresConferencia = conferencia;
}

// Recebe cada atleta lido da FPH ANTES de o nome ser abreviado e guarda o código de quem precisa de proteção.
// estado.menores: categorias de menor de idade. estado.menoresJC: Jovens Cavaleiros (16 a 21 anos).
// Código repetido não atrapalha: o coletor tira as repetições antes de gravar.
export function registrarAtleta(estado, codigo, nome, categoria) {
  if (!nome || /\b\p{L}\.$/u.test(nome.trim())) return;   // o nome já veio abreviado: o código não serviria
  // a ordem importa: CAT_MENOR também aceita as categorias de menor, então a pergunta mais específica vem antes
  if (CAT_MENOR_BASE.test(categoria || '')) estado.menores.push(codigo(nome));
  else if (CAT_MENOR.test(categoria)) estado.menoresJC.push(codigo(nome));
}

// A FPH às vezes deixa em branco a categoria do atleta. Se a prova é só de categorias protegidas
// ("1,05M - JCB"), vale a categoria da prova. Se o título também cita adultos ("SR/JR/U25"), não dá para
// saber. Prova infantil fica de fora daqui: ela já tem regra própria na coleta, pelo nome da prova.
const CITA_ADULTO = /\b(SR[ET]?|S[ÊE]NIOR|U25|AM[ABT]?|AMAZONAS|M[ABT]?|AST|L[ABT]?|SE|CN\d?|HC|ANOS|ABER?|ABERTA|GP|GRANDE PR[ÊE]MIO|CAVT)\b/i;
export function categoriaDe(categoria, prova) {
  if (categoria) return categoria;
  const titulo = `${prova?.nome || ''} ${prova?.desc || ''}`.replace(/\d[,.]\d+\s*M\b/gi, ' ');   // tira a altura
  return CAT_MENOR.test(titulo) && !CAT_INFANTIL.test(titulo) && !CITA_ADULTO.test(titulo) ? titulo : '';
}

// O criador do cavalo às vezes é o próprio atleta protegido, com o nome completo.
// Recebe as linhas da ordem de entrada e devolve quantos nomes mudaram.
export function abreviarCriadores(linhas, estaProtegido) {
  let mudou = 0;
  for (const linha of linhas) {
    if (!linha.criador || !estaProtegido(linha.criador)) continue;
    const novo = abreviar(linha.criador);
    if (novo !== linha.criador) { linha.criador = novo; mudou++; }
  }
  return mudou;
}
