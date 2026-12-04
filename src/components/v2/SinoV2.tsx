"use client";

// Sino da V2: contador de não lidas no ícone e uma gaveta à direita com Todas / Não lidas / Lidas,
// "Marcar todas como lidas" e marcar uma a uma. Abrir um aviso marca como lido e leva ao lugar dele.
// Atualiza sozinho a cada minuto e quando a aba volta a ficar visível.
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiPath } from "@/lib/path";

type Aviso = { id: string; tipo: string; titulo: string; detalhe: string | null; link: string | null; criadoEm: string; lidoEm: string | null };
type Aba = "todas" | "nao" | "lidas";

function quando(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

export default function SinoV2() {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [aba, setAba] = useState<Aba>("todas");
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const [naoLidos, setNaoLidos] = useState(0);

  const carregar = useCallback(async () => {
    const r = await fetch(apiPath("/api/v2/avisos")).catch(() => null);
    if (!r?.ok) return;
    const d = await r.json();
    setAvisos(d.avisos);
    setNaoLidos(d.naoLidos);
  }, []);

  useEffect(() => {
    carregar();
    const t = setInterval(carregar, 60000);
    const vis = () => { if (document.visibilityState === "visible") carregar(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [carregar]);

  // Contador também no título da aba do navegador.
  useEffect(() => {
    const limpo = document.title.replace(/^\(\d+\)\s*/, "");
    document.title = naoLidos > 0 ? `(${naoLidos}) ${limpo}` : limpo;
  }, [naoLidos]);

  useEffect(() => {
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [aberto]);

  async function marcar(corpo: { ids?: string[]; todos?: boolean }) {
    const r = await fetch(apiPath("/api/v2/avisos"), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }).catch(() => null);
    if (r?.ok) { const d = await r.json(); setAvisos(d.avisos); setNaoLidos(d.naoLidos); }
  }
  function abrirAviso(a: Aviso) {
    if (!a.lidoEm) marcar({ ids: [a.id] });
    if (a.link) { setAberto(false); router.push(a.link); }
  }

  const lista = avisos.filter((a) => (aba === "todas" ? true : aba === "nao" ? !a.lidoEm : !!a.lidoEm));

  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-label={naoLidos ? `Notificações: ${naoLidos} não lidas` : "Notificações"}
        title="Notificações"
        className="relative grid h-9 w-9 place-items-center rounded-lg text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)] hover:text-[var(--v2-tinta)]"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0" /></svg>
        {naoLidos > 0 && <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[var(--v2-vermelho)] px-1 text-[10px] font-bold text-white">{naoLidos > 9 ? "9+" : naoLidos}</span>}
      </button>
      {aberto && (
        <div className="fixed inset-0 z-[60]">
          <div className="absolute inset-0 bg-black/20" onClick={() => setAberto(false)} aria-hidden="true" />
          <aside role="dialog" aria-modal="true" aria-labelledby="sino-t" className="absolute bottom-0 right-0 top-0 flex w-[min(400px,92vw)] flex-col border-l border-[var(--v2-linha)] bg-[var(--v2-sup)] shadow-2xl">
            <div className="flex items-center gap-2 border-b border-[var(--v2-linha)] px-4 py-3">
              <h2 id="sino-t" className="flex-1 text-[15px] font-semibold text-[var(--v2-tinta)]">Notificações</h2>
              {naoLidos > 0 && <button type="button" onClick={() => marcar({ todos: true })} className="rounded-lg px-2 py-1 text-xs font-semibold text-[var(--v2-tinta)] hover:bg-[var(--v2-hover)]">Marcar todas como lidas</button>}
              <button type="button" onClick={() => setAberto(false)} aria-label="Fechar" className="grid h-8 w-8 place-items-center rounded-lg text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)]">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
              </button>
            </div>
            <div role="tablist" className="flex gap-1 border-b border-[var(--v2-linha)] px-3 py-2">
              {([["todas", "Todas"], ["nao", `Não lidas${naoLidos ? ` (${naoLidos})` : ""}`], ["lidas", "Lidas"]] as [Aba, string][]).map(([k, t]) => (
                <button key={k} type="button" role="tab" aria-selected={aba === k} onClick={() => setAba(k)}
                  className={`rounded-full px-3 py-1 text-xs font-medium ${aba === k ? "bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)]"}`}>
                  {t}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto p-2">
              {lista.length === 0 ? (
                <p className="px-3 py-10 text-center text-[var(--v2-fraco)]">{aba === "nao" ? "Nada novo por aqui." : "Nenhuma notificação."}</p>
              ) : (
                lista.map((a) => (
                  <div key={a.id} className={`group flex items-start gap-2 rounded-xl px-3 py-2.5 ${a.lidoEm ? "" : "bg-[var(--v2-pri-suave)]"}`}>
                    <button type="button" onClick={() => abrirAviso(a)} className="min-w-0 flex-1 text-left">
                      <b className={`block text-[13px] ${a.lidoEm ? "font-medium text-[var(--v2-texto)]" : "font-semibold text-[var(--v2-tinta)]"}`}>{a.titulo}</b>
                      {a.detalhe && <span className="block text-xs text-[var(--v2-mudo)]">{a.detalhe}</span>}
                      <span className="mt-0.5 block text-[11px] text-[var(--v2-fraco)]">{quando(a.criadoEm)}</span>
                    </button>
                    {!a.lidoEm && (
                      <button type="button" onClick={() => marcar({ ids: [a.id] })} aria-label={`Marcar como lida: ${a.titulo}`} title="Marcar como lida"
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[var(--v2-mudo)] hover:bg-[var(--v2-sup)] hover:text-[var(--v2-tinta)]">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
