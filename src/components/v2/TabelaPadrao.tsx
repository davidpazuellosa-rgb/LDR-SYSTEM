"use client";

// Tabela padrão da V2: busca, botão Filtros (chips por grupo), botão Ordem (campo e direção),
// ações à direita da barra e a tabela num painel branco único (sem card dentro de card).
// Toda tabela da V2 usa esta peça; a lógica fica em tabela.ts.
import { useEffect, useMemo, useRef, useState } from "react";
import { aplicarTabela, filtrosAtivos, TODOS, type EstadoTabela, type FiltroDef, type OrdemDef } from "@/components/v2/tabela";

export type ColunaV2<T> = { chave: string; titulo: string; celula: (l: T) => React.ReactNode; direita?: boolean };

function Pop({ aberto, fechar, rotulo, children }: { aberto: boolean; fechar: () => void; rotulo: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!ref.current?.parentElement?.contains(e.target as Node)) fechar(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") fechar(); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto, fechar]);
  if (!aberto) return null;
  return (
    <div ref={ref} role="dialog" aria-label={rotulo} className="absolute left-0 top-11 z-40 w-[300px] rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-3.5 shadow-lg">
      {children}
    </div>
  );
}

const chip = (on: boolean) =>
  `rounded-full border px-2.5 py-1 text-xs font-medium ${on ? "border-[var(--v2-pri)] bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "border-[var(--v2-linha)] bg-[var(--v2-sup)] text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)] hover:text-[var(--v2-tinta)]"}`;
const botao = "inline-flex h-[38px] items-center gap-2 rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3.5 font-medium text-[var(--v2-mudo)] hover:border-[var(--v2-fraco)] hover:text-[var(--v2-tinta)]";

export default function TabelaPadrao<T>({
  linhas,
  colunas,
  chaveDa,
  buscaEm,
  placeholder = "Buscar…",
  filtros = [],
  ordens = [],
  ordemInicial = null,
  acoes,
  vazio = "Nada encontrado.",
  destaque,
}: {
  linhas: T[];
  colunas: ColunaV2<T>[];
  chaveDa: (l: T) => string;
  buscaEm: (l: T) => string;
  placeholder?: string;
  filtros?: FiltroDef<T>[];
  ordens?: OrdemDef<T>[];
  ordemInicial?: EstadoTabela["ordem"];
  acoes?: React.ReactNode;
  vazio?: string;
  destaque?: (l: T) => "alerta" | null;
}) {
  const [estado, setEstado] = useState<EstadoTabela>({ q: "", filtros: {}, ordem: ordemInicial ?? (ordens[0] ? { chave: ordens[0].chave, dir: 1 } : null) });
  const [pop, setPop] = useState<"f" | "o" | null>(null);
  const visiveis = useMemo(() => aplicarTabela(linhas, estado, { buscaEm, filtros, ordens }), [linhas, estado, buscaEm, filtros, ordens]);
  const nFiltros = filtrosAtivos(estado);
  const ordemAtual = ordens.find((o) => o.chave === estado.ordem?.chave);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <label className="flex h-[38px] min-w-[180px] flex-1 basis-[300px] items-center gap-2 rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3 text-[var(--v2-fraco)] focus-within:border-[var(--v2-pri)]">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input
            type="search"
            value={estado.q}
            onChange={(e) => setEstado((s) => ({ ...s, q: e.target.value }))}
            placeholder={placeholder}
            aria-label={placeholder}
            className="min-w-0 flex-1 bg-transparent text-[var(--v2-texto)] outline-none placeholder:text-[var(--v2-fraco)]"
          />
        </label>
        {filtros.length > 0 && (
          <div className="relative">
            <button type="button" className={botao} aria-expanded={pop === "f"} onClick={() => setPop(pop === "f" ? null : "f")}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 5h16l-6 8v5l-4 2v-7z" /></svg>
              Filtros
              {nFiltros > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[var(--v2-pri)] px-1.5 text-[11px] font-bold text-[var(--v2-pri-txt)]">{nFiltros}</span>}
            </button>
            <Pop aberto={pop === "f"} fechar={() => setPop(null)} rotulo="Filtros">
              {filtros.map((f, i) => (
                <div key={f.chave} className={i ? "mt-3" : ""}>
                  <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[var(--v2-fraco)]">{f.titulo}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {[[TODOS, "Todos"] as [string, string], ...f.opcoes].map(([v, r]) => {
                      const on = (estado.filtros[f.chave] || TODOS) === v;
                      return (
                        <button key={v} type="button" aria-pressed={on} className={chip(on)} onClick={() => setEstado((s) => ({ ...s, filtros: { ...s.filtros, [f.chave]: v } }))}>
                          {r}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <div className="mt-3 flex justify-end border-t border-[var(--v2-linha)] pt-2.5">
                <button type="button" className="rounded-lg px-2.5 py-1 text-xs font-semibold text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)]" onClick={() => setEstado((s) => ({ ...s, filtros: {} }))}>
                  Limpar
                </button>
              </div>
            </Pop>
          </div>
        )}
        {ordens.length > 0 && (
          <div className="relative">
            <button type="button" className={botao} aria-expanded={pop === "o"} onClick={() => setPop(pop === "o" ? null : "o")}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M7 4v16M4 7l3-3 3 3M17 20V4M14 17l3 3 3-3" /></svg>
              Ordem: {ordemAtual?.titulo || "—"}
            </button>
            <Pop aberto={pop === "o"} fechar={() => setPop(null)} rotulo="Ordenar">
              <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[var(--v2-fraco)]">Ordenar por</div>
              <div className="flex flex-wrap gap-1.5">
                {ordens.map((o) => {
                  const on = estado.ordem?.chave === o.chave;
                  return (
                    <button key={o.chave} type="button" aria-pressed={on} className={chip(on)} onClick={() => setEstado((s) => ({ ...s, ordem: { chave: o.chave, dir: s.ordem?.dir ?? 1 } }))}>
                      {o.titulo}
                    </button>
                  );
                })}
              </div>
              <div className="mb-1.5 mt-3 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[var(--v2-fraco)]">Direção</div>
              <div className="flex gap-1.5">
                {([[1, "Crescente"], [-1, "Decrescente"]] as const).map(([d, r]) => {
                  const on = (estado.ordem?.dir ?? 1) === d;
                  return (
                    <button key={d} type="button" aria-pressed={on} className={chip(on)} onClick={() => setEstado((s) => ({ ...s, ordem: { chave: s.ordem?.chave ?? ordens[0].chave, dir: d } }))}>
                      {r}
                    </button>
                  );
                })}
              </div>
            </Pop>
          </div>
        )}
        <span className="flex-1" />
        {acoes}
      </div>

      <div className="overflow-hidden rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)]">
        <div className="overflow-x-auto">
          <table className="v2-tabela w-full text-left">
            <thead>
              <tr>
                {colunas.map((c) => (
                  <th key={c.chave} className={`whitespace-nowrap border-b border-[var(--v2-linha)] px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--v2-fraco)] ${c.direita ? "text-right" : ""}`}>
                    {c.titulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visiveis.map((l) => (
                <tr key={chaveDa(l)} className="border-b border-[var(--v2-linha)] last:border-0">
                  {colunas.map((c, i) => (
                    <td
                      key={c.chave}
                      className={`px-3 py-2.5 align-middle ${c.direita ? "text-right" : ""} ${i === 0 && destaque?.(l) === "alerta" ? "shadow-[inset_3px_0_0_var(--v2-vermelho)]" : ""}`}
                    >
                      {c.celula(l)}
                    </td>
                  ))}
                </tr>
              ))}
              {visiveis.length === 0 && (
                <tr>
                  <td colSpan={colunas.length} className="px-3 py-8 text-center text-[var(--v2-fraco)]">{vazio}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
