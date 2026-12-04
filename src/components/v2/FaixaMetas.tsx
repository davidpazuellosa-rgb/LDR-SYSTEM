"use client";

// Faixa de metas da V2: as metas ativas da pessoa (dia, semana, mês) sempre à vista, abaixo do topo.
// Recolhe para uma setinha; a escolha fica num cookie. Some quando não há meta.
import { useState } from "react";
import { lembrar } from "@/components/v2/lembrar";

export type FaixaMeta = {
  id: string;
  prazo: string; // diaria | semanal | mensal
  tipo: string; // preenchimento | correcao | validacao
  rotulo: string;
  feito: number;
  alvo: number;
  esperado: number;
  status: "ok" | "risco" | "atrasado";
};

const PRAZO: Record<string, string> = { diaria: "Hoje", semanal: "Semana", mensal: "Mês" };
const ORDEM: Record<string, number> = { diaria: 0, semanal: 1, mensal: 2 };
const TIPO: Record<string, string> = { preenchimento: "linhas", correcao: "correções", validacao: "validações" };
const COR = { ok: "bg-[var(--v2-verde)]", risco: "bg-[var(--v2-ambar)]", atrasado: "bg-[var(--v2-vermelho)]" } as const;
const TEXTO = { ok: "No ritmo", risco: "Atenção", atrasado: "Abaixo do ritmo" } as const;

function Seta({ cima }: { cima: boolean }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={cima ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} />
    </svg>
  );
}

export default function FaixaMetas({ metas, recolhidaInicial = false }: { metas: FaixaMeta[]; recolhidaInicial?: boolean }) {
  const [recolhida, setRecolhida] = useState(recolhidaInicial);
  if (metas.length === 0) return null;
  const alternar = () =>
    setRecolhida((v) => {
      lembrar("v2_faixa", !v);
      return !v;
    });
  const lista = [...metas].sort((a, b) => (ORDEM[a.prazo] ?? 9) - (ORDEM[b.prazo] ?? 9)).slice(0, 4);

  return (
    <div className="relative shrink-0 border-b border-[var(--v2-linha)] bg-[var(--v2-sup)]">
      {!recolhida && (
        <div className="flex items-center gap-6 overflow-x-auto px-5 py-2.5" aria-label="Suas metas">
          {lista.map((m) => {
            const pc = m.alvo > 0 ? Math.min(100, (m.feito / m.alvo) * 100) : 0;
            return (
              <div key={m.id} className="flex min-w-[190px] items-center gap-3" title={`${m.rotulo} · ${TEXTO[m.status]} (esperado até agora: ${m.esperado})`}>
                <span className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[var(--v2-fraco)]">{PRAZO[m.prazo] || m.prazo}</span>
                <span className="whitespace-nowrap tabular-nums">
                  <b className="text-[15px] text-[var(--v2-tinta)]">{m.feito}</b>
                  <span className="text-xs text-[var(--v2-fraco)]"> de {m.alvo} {TIPO[m.tipo] || ""}</span>
                </span>
                <span className="h-1.5 w-24 overflow-hidden rounded-full bg-[var(--v2-hover)]" aria-hidden="true">
                  <i className={`block h-full rounded-full ${pc >= 100 ? COR.ok : "bg-[var(--v2-pri)]"}`} style={{ width: `${pc}%` }} />
                </span>
                <span className={`h-2 w-2 shrink-0 rounded-full ${COR[m.status]}`} aria-label={TEXTO[m.status]} />
              </div>
            );
          })}
        </div>
      )}
      <button
        type="button"
        onClick={alternar}
        aria-expanded={!recolhida}
        aria-label={recolhida ? "Mostrar suas metas" : "Recolher suas metas"}
        title={recolhida ? "Mostrar metas" : "Recolher metas"}
        className="absolute bottom-0 right-5 z-10 grid h-6 w-6 translate-y-1/2 place-items-center rounded-full border border-[var(--v2-linha)] bg-[var(--v2-sup)] text-[var(--v2-mudo)] shadow-sm hover:text-[var(--v2-tinta)]"
      >
        <Seta cima={!recolhida} />
      </button>
    </div>
  );
}
