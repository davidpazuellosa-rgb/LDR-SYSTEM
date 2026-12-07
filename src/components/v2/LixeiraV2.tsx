"use client";

// Configurações › Lixeira (V2, admin), como na maquete: planilhas e linhas apagadas nos últimos 30
// dias, com quem apagou e quanto falta para sumir. Restaurar (e excluir de vez, para planilhas).
import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiPath } from "@/lib/path";
import { useToast } from "@/components/Toast";
import TabelaPadrao, { type ColunaV2 } from "@/components/v2/TabelaPadrao";

export type ItemLx = { id: string; tipo: "planilha" | "linha"; titulo: string; por: string | null; em: string; detalhe: string };
const DIAS = 30;
const ha = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 864e5));
const btn = "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold";

export default function LixeiraV2({ itens }: { itens: ItemLx[] }) {
  const toast = useToast(), router = useRouter();
  const [excluir, setExcluir] = useState<ItemLx | null>(null);
  async function restaurar(x: ItemLx) {
    const url = x.tipo === "planilha" ? `/api/lixeira/${x.id}` : `/api/contacts/${x.id}/restore`;
    const r = await fetch(apiPath(url), { method: "POST" }).catch(() => null);
    if (!r?.ok) { toast.error("Não foi possível restaurar.", (await r?.json().catch(() => ({})))?.error || ""); return; }
    toast.success("Restaurado.", x.titulo);
    router.refresh();
  }
  async function apagar(x: ItemLx) {
    const r = await fetch(apiPath(`/api/lixeira/${x.id}`), { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast.error("Não foi possível excluir.", (await r?.json().catch(() => ({})))?.error || ""); return; }
    setExcluir(null);
    toast.success("Excluído de vez.", x.titulo);
    router.refresh();
  }
  const colunas: ColunaV2<ItemLx>[] = [
    { chave: "t", titulo: "Item", celula: (x) => <div><b className="block font-semibold text-[var(--v2-tinta)]">{x.titulo}</b><small className="text-[var(--v2-fraco)]">{x.detalhe}</small></div> },
    { chave: "tp", titulo: "Tipo", celula: (x) => (x.tipo === "planilha" ? "Planilha" : "Linha") },
    { chave: "p", titulo: "Apagado por", celula: (x) => <span className="text-[var(--v2-mudo)]">{x.por?.split(" ")[0] || "—"}</span> },
    { chave: "q", titulo: "Quando", celula: (x) => <span className="text-[var(--v2-mudo)]">{ha(x.em) === 0 ? "hoje" : `há ${ha(x.em)} ${ha(x.em) === 1 ? "dia" : "dias"}`}</span> },
    { chave: "s", titulo: "Some em", celula: (x) => { const r = Math.max(0, DIAS - ha(x.em)); return <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${r <= 5 ? "bg-[var(--v2-vermelho-suave)] text-[var(--v2-vermelho)]" : r <= 10 ? "bg-[var(--v2-ambar-suave)] text-[var(--v2-ambar)]" : "bg-[var(--v2-hover)] text-[var(--v2-mudo)]"}`}>{r} dias</span>; } },
    { chave: "a", titulo: "", direita: true, celula: (x) => (
      <span className="inline-flex items-center gap-1">
        <button type="button" onClick={() => restaurar(x)} className={`${btn} bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]`}>Restaurar</button>
        {x.tipo === "planilha" && <button type="button" onClick={() => setExcluir(x)} title="Excluir de vez" aria-label={`Excluir ${x.titulo} de vez`} className="grid h-8 w-8 place-items-center rounded-lg text-[var(--v2-mudo)] hover:bg-[var(--v2-vermelho-suave)] hover:text-[var(--v2-vermelho)]"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg></button>}
      </span>
    ) },
  ];
  return (
    <>
      <TabelaPadrao
        linhas={itens}
        colunas={colunas}
        chaveDa={(x) => `${x.tipo}:${x.id}`}
        buscaEm={(x) => `${x.titulo} ${x.por || ""} ${x.detalhe}`}
        placeholder="Buscar item ou pessoa…"
        filtros={[{ chave: "tipo", titulo: "Tipo", opcoes: [["planilha", "Planilha"], ["linha", "Linha"]], valor: (x) => x.tipo }]}
        ordens={[{ chave: "resta", titulo: "Some primeiro", valor: (x) => x.em }, { chave: "ha", titulo: "Mais recentes", valor: (x) => -new Date(x.em).getTime() }, { chave: "t", titulo: "Nome (A–Z)", valor: (x) => x.titulo.toLowerCase() }]}
        acoes={<span className="whitespace-nowrap rounded-full bg-[var(--v2-hover)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--v2-mudo)]">{itens.length} {itens.length === 1 ? "item" : "itens"} · guarda por 30 dias</span>}
        vazio="A lixeira está vazia."
        destaque={(x) => (DIAS - ha(x.em) <= 5 ? "alerta" : null)}
      />
      <p className="mt-2.5 text-xs text-[var(--v2-fraco)]">Depois de 30 dias o item some sozinho. Restaurar e excluir ficam na auditoria.</p>
      {excluir && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-[rgba(13,33,73,.35)] p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setExcluir(null); }}>
          <div role="dialog" aria-modal="true" aria-label="Excluir de vez" className="w-[min(420px,100%)] rounded-[16px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-5 shadow-2xl">
            <h2 className="text-[17px] font-semibold text-[var(--v2-tinta)]">Excluir de vez?</h2>
            <p className="mt-1 text-[13px] text-[var(--v2-mudo)]"><b className="text-[var(--v2-tinta)]">{excluir.titulo}</b> será apagada para sempre. Não dá para desfazer.</p>
            <div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => setExcluir(null)} className="h-[38px] rounded-[10px] border border-[var(--v2-linha)] px-3.5 font-medium text-[var(--v2-mudo)]">Cancelar</button><button type="button" onClick={() => apagar(excluir)} className="h-[38px] rounded-[10px] bg-[var(--v2-vermelho)] px-3.5 font-semibold text-white">Excluir de vez</button></div>
          </div>
        </div>
      )}
    </>
  );
}
