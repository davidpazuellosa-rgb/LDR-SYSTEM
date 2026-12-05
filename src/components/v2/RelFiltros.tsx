"use client";

// Filtros e exportação dos Relatórios (V2): trocar um filtro muda o endereço (a tela recarrega
// com os dados novos). CSV sai do que está na tela; PDF usa a impressão do navegador.
import { usePathname, useRouter, useSearchParams } from "next/navigation";

type Op = [string, string];
const sel = "h-[38px] rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3 text-[13px] text-[var(--v2-texto)] outline-none focus:border-[var(--v2-pri)]";
const btn = "inline-flex h-[38px] items-center gap-2 rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3.5 font-medium text-[var(--v2-mudo)] hover:border-[var(--v2-fraco)] hover:text-[var(--v2-tinta)]";

export default function RelFiltros({ filtros, csv, pdf }: { filtros: { nome: string; rotulo: string; valor: string; ops: Op[] }[]; csv?: { arquivo: string; linhas: (string | number)[][] }; pdf?: boolean }) {
  const router = useRouter(), caminho = usePathname(), sp = useSearchParams();
  const mudar = (k: string, v: string) => { const u = new URLSearchParams(sp.toString()); if (v) u.set(k, v); else u.delete(k); router.push(`${caminho}?${u}`); };
  function baixarCsv() {
    if (!csv) return;
    const txt = "﻿" + csv.linhas.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([txt], { type: "text/csv;charset=utf-8" }));
    a.download = csv.arquivo;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2.5 print:hidden">
      {filtros.map((f) => <select key={f.nome} aria-label={f.rotulo} value={f.valor} onChange={(e) => mudar(f.nome, e.target.value)} className={sel}>{f.ops.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>)}
      <span className="flex-1" />
      {pdf && <button type="button" onClick={() => window.print()} className={btn}>Exportar PDF</button>}
      {csv && <button type="button" onClick={baixarCsv} className={btn}>Exportar CSV</button>}
    </div>
  );
}
