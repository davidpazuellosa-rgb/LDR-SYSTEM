// Peças visuais repetidas nas telas da V2 (painel, número, barra, selo), como na maquete.
// Sem estado: servem a telas do servidor e do cliente.
import type { ReactNode } from "react";

export const Painel = ({ titulo, children, className = "" }: { titulo?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-[18px] ${className}`}>
    {titulo && <h3 className="mb-3 text-[14px] font-semibold text-[var(--v2-tinta)]">{titulo}</h3>}
    {children}
  </section>
);
export const Numero = ({ rotulo, valor, contexto }: { rotulo: string; valor: ReactNode; contexto?: ReactNode }) => (
  <div className="rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-[18px] py-4">
    <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--v2-fraco)]">{rotulo}</div>
    <div className="mt-1 text-[27px] font-semibold tabular-nums leading-tight text-[var(--v2-tinta)]">{valor}</div>
    {contexto && <div className="mt-0.5 text-xs text-[var(--v2-mudo)]">{contexto}</div>}
  </div>
);
export const Barra = ({ pct, verde }: { pct: number; verde?: boolean }) => (
  <span className="block h-1.5 w-full overflow-hidden rounded-full bg-[var(--v2-hover)]"><i className={`block h-full rounded-full ${verde ? "bg-[var(--v2-verde)]" : "bg-[var(--v2-pri)]"}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></span>
);
const SELO = { g: "bg-[var(--v2-verde-suave)] text-[var(--v2-verde)]", a: "bg-[var(--v2-ambar-suave)] text-[var(--v2-ambar)]", r: "bg-[var(--v2-vermelho-suave)] text-[var(--v2-vermelho)]", b: "bg-[var(--v2-pri-suave)] text-[var(--v2-tinta)]", n: "bg-[var(--v2-hover)] text-[var(--v2-mudo)]" } as const;
export const Selo = ({ cor = "n", children }: { cor?: keyof typeof SELO; children: ReactNode }) => (
  <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${SELO[cor]}`}>{children}</span>
);
export const nf = (n: number) => n.toLocaleString("pt-BR");
export const Rodape = ({ children }: { children: ReactNode }) => <div className="mt-3 border-t border-[var(--v2-linha)] pt-2.5 text-xs text-[var(--v2-fraco)]">{children}</div>;
