// Regras puras da planilha V2 (sem React): página de cada linha, páginas do rodapé, filtros da
// barra (busca, só incompletas, filtro de escrita), cor automática da célula e colagem em bloco.
import { ufSiglaEstrita } from "@/lib/uf";
import { soTracos, valorConta, ehNaoPossui, suspeitasEscrita, ROTULO_MOTIVO } from "@/lib/valor-conta";
import { PAGINA_COL, PREFIXO_PAGINA } from "@/lib/base-abas";
import { tsvParaMatriz } from "@/lib/tsv";
import { isRowVazia } from "@/lib/completude";

export type Linha = { id: string; [k: string]: string | null | undefined };
export type Valores = Record<string, Record<string, string>>; // colunas personalizadas: id → chave → valor
export type CellFmt = { b?: boolean; i?: boolean; s?: boolean; color?: string; bg?: string; align?: "left" | "center" | "right" };
export const SEM_UF = "__no_uf__";

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Resultado guardado POR LINHA: cada edição troca só o objeto da linha editada (as outras continuam
// as mesmas), então só ela é recalculada. Antes, cada gravação (sua ou de colega) refazia contas
// sobre a planilha inteira e a tela travava por um instante.
export function porLinha<T>(calc: (l: Linha, cv: Record<string, string> | undefined) => T) {
  const m = new WeakMap<Linha, { cv: Record<string, string> | undefined; dep: unknown; v: T }>();
  return (l: Linha, cv: Record<string, string> | undefined, dep: unknown): T => {
    const c = m.get(l);
    if (c && c.cv === cv && c.dep === dep) return c.v;
    const v = calc(l, cv);
    m.set(l, { cv, dep, v });
    return v;
  };
}

// Página da linha: a página nomeada (coluna oculta __pagina__) vence o estado.
export function paginaDe(l: Linha, custom: Valores): string {
  const p = custom[l.id]?.[PAGINA_COL];
  if (p) return PREFIXO_PAGINA + p;
  const e = (l.estado || "").trim();
  return e ? ufSiglaEstrita(e) ?? e.toUpperCase() : SEM_UF;
}

// Linha sem nenhum dado: a MESMA regra da V1 e dos painéis (estado e região vêm sozinhos ao criar).
export const linhaVazia = (l: Linha, custom: Valores) => isRowVazia(l, custom[l.id]);

// Páginas do rodapé: "Todas", depois as UFs (guardadas + as que têm linhas), "Sem UF" se alguma
// linha com dado não tem estado, e as páginas nomeadas no fim. Como na V1, a contagem de cada uma
// ignora as linhas em branco (elas aparecem na grade, mas não são contatos).
export function paginasDoRodape(linhas: Linha[], custom: Valores, abas: string[], paginas: string[], vazia: (l: Linha) => boolean) {
  const conta = new Map<string, number>();
  let total = 0;
  for (const l of linhas) {
    const p = paginaDe(l, custom), n = vazia(l) ? 0 : 1;
    conta.set(p, (conta.get(p) || 0) + n);
    total += n;
  }
  const ufs = [...new Set([...abas, ...[...conta.keys()].filter((k) => k !== SEM_UF && !k.startsWith(PREFIXO_PAGINA))])].sort();
  const lista: { chave: string; nome: string; n: number }[] = [{ chave: "", nome: "Todas", n: total }];
  for (const u of ufs) lista.push({ chave: u, nome: u, n: conta.get(u) || 0 });
  if (conta.get(SEM_UF)) lista.push({ chave: SEM_UF, nome: "Sem UF", n: conta.get(SEM_UF) || 0 });
  for (const p of paginas) lista.push({ chave: PREFIXO_PAGINA + p, nome: p, n: conta.get(PREFIXO_PAGINA + p) || 0 });
  return lista;
}

export type Escrita = "todas" | "traco" | "grafia";
export function temTraco(l: Linha, custom: Valores, chaves: string[]) {
  return chaves.some((k) => soTracos(String(l[k] ?? custom[l.id]?.[k] ?? "")));
}
export function temGrafia(l: Linha, custom: Valores, chaves: string[]) {
  return chaves.some((k) => suspeitasEscrita(String(l[k] ?? custom[l.id]?.[k] ?? "")).length > 0);
}

export function filtrar(
  linhas: Linha[],
  custom: Valores,
  o: { pagina: string; q: string; inc: boolean; escrita: Escrita; chaves: string[]; completa: (l: Linha) => boolean },
): Linha[] {
  const t = semAcento(o.q.trim());
  return linhas.filter((l) => {
    if (o.pagina && paginaDe(l, custom) !== o.pagina) return false;
    if (o.inc && o.completa(l)) return false;
    if (o.escrita === "traco" && !temTraco(l, custom, o.chaves)) return false;
    if (o.escrita === "grafia" && !temGrafia(l, custom, o.chaves)) return false;
    if (t) {
      const txt = o.chaves.map((k) => String(l[k] ?? custom[l.id]?.[k] ?? "")).join(" ");
      if (!semAcento(txt).includes(t)) return false;
    }
    return true;
  });
}

// Classe automática da célula, como na maquete: hif (só traços) · nao (Não possui) · vaz (vazia,
// só nas colunas que contam) · gra (escrita suspeita, só com o filtro de escrita ligado).
// Lembrado por valor: a tela redesenha as células visíveis a cada tecla e a checagem de escrita
// (expressões de texto) não precisa ser refeita para o mesmo texto.
const lembrados = new Map<string, string>();
function lembrar(chave: string, calc: () => string): string {
  const v = lembrados.get(chave);
  if (v !== undefined) return v;
  if (lembrados.size > 20000) lembrados.clear();
  const r = calc();
  lembrados.set(chave, r);
  return r;
}

export function classeCelula(v: string, conta: boolean, mostrarGrafia: boolean): "hif" | "nao" | "vaz" | "gra" | "" {
  return lembrar(`c${conta ? 1 : 0}${mostrarGrafia ? 1 : 0}\u0001${v}`, () => classeCelulaCalc(v, conta, mostrarGrafia)) as "hif" | "nao" | "vaz" | "gra" | "";
}
function classeCelulaCalc(v: string, conta: boolean, mostrarGrafia: boolean): "hif" | "nao" | "vaz" | "gra" | "" {
  if (soTracos(v)) return "hif";
  if (ehNaoPossui(v)) return "nao";
  if (!valorConta(v)) return conta ? "vaz" : "";
  if (mostrarGrafia && suspeitasEscrita(v).length) return "gra";
  return "";
}
export function dicaCelula(v: string): string {
  return lembrar(`d\u0001${v}`, () => dicaCelulaCalc(v));
}
function dicaCelulaCalc(v: string): string {
  if (soTracos(v)) return "Só traços não conta: escreva Não possui";
  const m = suspeitasEscrita(v);
  return m.length ? `Escrita suspeita: ${m.map((x) => ROTULO_MOTIVO[x]).join(", ")}` : "";
}

// Mesclas (as mesmas da V1, em headers.__merges__): só desenha quando as linhas e as colunas da
// mescla estão juntas na ordem atual da tela (busca, página ou ordenação podem separá-las; aí
// cada célula aparece sozinha, sem perder nada).
export type Mescla = { anchorId: string; anchorKey: string; rowIds: string[]; colKeys: string[] };
export function desenharMesclas(mesclas: Mescla[], ids: string[], cols: string[]) {
  const posL = new Map(ids.map((id, i) => [id, i])), posC = new Map(cols.map((k, i) => [k, i]));
  const ancora = new Map<string, { rs: number; cs: number }>();
  const coberta = new Map<string, string>(); // "r:c" coberta → "r:c" da âncora
  for (const m of mesclas) {
    const rs = m.rowIds.map((id) => posL.get(id)), cs = m.colKeys.map((k) => posC.get(k));
    if (rs.some((x) => x === undefined) || cs.some((x) => x === undefined)) continue;
    const r = (rs as number[]).sort((a, b) => a - b), c = (cs as number[]).sort((a, b) => a - b);
    if (r[r.length - 1] - r[0] !== r.length - 1 || c[c.length - 1] - c[0] !== c.length - 1) continue;
    if (r.length * c.length < 2) continue;
    const chave = `${r[0]}:${c[0]}`;
    if (coberta.has(chave) || ancora.has(chave)) continue;
    ancora.set(chave, { rs: r.length, cs: c.length });
    for (const rr of r) for (const cc of c) if (rr !== r[0] || cc !== c[0]) coberta.set(`${rr}:${cc}`, chave);
  }
  return { ancora, coberta };
}
export function mesclaDe(mesclas: Mescla[], id: string, key: string): Mescla | undefined {
  return mesclas.find((m) => m.rowIds.includes(id) && m.colKeys.includes(key));
}

// Texto colado (do Excel/Sheets: linhas por \n, colunas por \t) → matriz.
// Mesmo leitor da V1 (entende células entre aspas e ignora linhas vazias que sobram no começo/fim).
export function lerColagem(txt: string): string[][] {
  return tsvParaMatriz(txt);
}

// Telefone no padrão (00) 0000-0000 / (00) 00000-0000, só quando tem 10 ou 11 dígitos.
export function formatoTelefone(v: string): string | null {
  const d = v.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  return null;
}
