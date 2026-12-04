// Regras da tabela padrão da V2 (busca, filtros e ordem), sem React — testáveis sozinhas.
export type FiltroDef<T> = { chave: string; titulo: string; opcoes: [string, string][]; valor: (l: T) => string };
export type OrdemDef<T> = { chave: string; titulo: string; valor: (l: T) => string | number };
export type EstadoTabela = { q: string; filtros: Record<string, string>; ordem: { chave: string; dir: 1 | -1 } | null };

export const TODOS = "__todos__";
export const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function aplicarTabela<T>(
  linhas: T[],
  estado: EstadoTabela,
  cfg: { buscaEm: (l: T) => string; filtros?: FiltroDef<T>[]; ordens?: OrdemDef<T>[] },
): T[] {
  const q = semAcento(estado.q.trim());
  const ativos = (cfg.filtros || []).filter((f) => estado.filtros[f.chave] && estado.filtros[f.chave] !== TODOS);
  const saida = linhas.filter(
    (l) => (!q || semAcento(cfg.buscaEm(l)).includes(q)) && ativos.every((f) => f.valor(l) === estado.filtros[f.chave]),
  );
  const ord = estado.ordem && (cfg.ordens || []).find((o) => o.chave === estado.ordem!.chave);
  if (!ord) return saida;
  const dir = estado.ordem!.dir;
  // Ordem estável; texto compara em português (acentos e números no lugar certo).
  return saida
    .map((l, i) => ({ l, i, v: ord.valor(l) }))
    .sort((a, b) => {
      const r = typeof a.v === "number" && typeof b.v === "number" ? a.v - b.v : String(a.v).localeCompare(String(b.v), "pt-BR", { sensitivity: "base", numeric: true });
      return r * dir || a.i - b.i;
    })
    .map((x) => x.l);
}

export function filtrosAtivos(estado: EstadoTabela): number {
  return Object.values(estado.filtros).filter((v) => v && v !== TODOS).length;
}
