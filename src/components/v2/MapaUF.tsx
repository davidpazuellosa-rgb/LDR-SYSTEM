"use client";

// Mapa do progresso em blocos (um por estado), como na maquete. Clicar mostra os números do estado.
import { useState } from "react";
import { UF_GRADE, corPct } from "@/lib/v2-ldr-calc";

type Dados = Record<string, { linhas: number; completas: number; pct: number }>;
export default function MapaUF({ dados }: { dados: Dados }) {
  const [uf, setUf] = useState<string | null>(null);
  const x = uf ? dados[uf] : null;
  return (
    <>
      <div className="grid max-w-[460px] grid-cols-8 gap-[5px]" style={{ gridTemplateRows: "repeat(9,auto)" }}>
        {Object.entries(UF_GRADE).map(([u, [c, r]]) => {
          const d = dados[u];
          return (
            <button key={u} type="button" onClick={() => setUf(uf === u ? null : u)} title={d ? `${u}: ${d.pct}%` : `${u}: sem linhas`} aria-pressed={uf === u}
              className={`relative grid aspect-square place-items-center rounded-[10px] border border-[var(--v2-linha)] p-0 text-[12px] font-bold text-[#0d2149] hover:outline hover:outline-2 hover:outline-[var(--v2-pri)] ${uf === u ? "outline outline-2 outline-offset-1 outline-[var(--v2-pri)]" : ""}`}
              style={{ gridColumn: c + 1, gridRow: r + 1, background: d ? corPct(d.pct) : "var(--v2-hover)" }}>
              {u}{d && <small className="absolute bottom-[3px] text-[9px] font-medium opacity-80">{d.pct}%</small>}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-3 text-[11.5px] text-[var(--v2-mudo)]">
        {[["#d6dbe4", "<10%"], ["#f08a4b", "10–29%"], ["#f2c14e", "30–54%"], ["#7bc96f", "55–79%"], ["#00a651", "80%+"]].map(([c, t]) => <span key={t}><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-[3px] align-[-1px]" style={{ background: c }} />{t}</span>)}
      </div>
      <div className="mt-3 border-t border-[var(--v2-linha)] pt-2.5 text-xs text-[var(--v2-fraco)]" aria-live="polite">
        {!uf ? "Clique em um estado para ver os números." : x ? <><b className="text-[var(--v2-tinta)]">{uf}</b>: {x.completas.toLocaleString("pt-BR")} de {x.linhas.toLocaleString("pt-BR")} linhas completas ({x.pct}%).</> : <><b className="text-[var(--v2-tinta)]">{uf}</b>: nenhuma linha nas planilhas.</>}
      </div>
    </>
  );
}
