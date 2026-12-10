"use client";

// Faixa de abas da V2, acima do topo (como na maquete e num navegador).
// O menu troca a página da aba atual; "+" abre uma aba nova no início; Ctrl/Cmd+clique num item do
// menu abre ele numa aba nova (o menu avisa por um evento "v2:nova-aba"); × fecha.
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { avisarNavegacao } from "@/components/v2/ProgressoV2";
import { useTitle } from "@/components/TitleContext";
import { itemDoCaminho } from "@/components/v2/nav";
import Icone from "@/components/v2/Icone";
import { normalizar, trocarAtual, abrirNova, fechar, type EstadoAbas, type AbaV2 } from "@/components/v2/abas";

const CHAVE = "v2:abas";
const tituloDe = (url: string, admin: boolean) => itemDoCaminho(url.split("?")[0], admin)?.item.titulo || "LDR Hub V2";

export default function AbasV2({ admin }: { admin: boolean }) {
  const router = useRouter();
  const caminho = usePathname() || "/v2";
  const { title, trail } = useTitle();
  const inicio: AbaV2 = { url: "/v2", titulo: tituloDe("/v2", admin) };
  const [e, setE] = useState<EstadoAbas>({ abas: [{ url: caminho, titulo: tituloDe(caminho, admin) }], atual: 0 });
  const carregou = useRef(false);

  // Abre: recupera as abas guardadas; a aba atual passa a ser a página que está aberta agora.
  useEffect(() => {
    let salvo: EstadoAbas | null = null;
    try { salvo = JSON.parse(localStorage.getItem(CHAVE) || "null"); } catch {}
    const url = caminho + window.location.search;
    setE(trocarAtual(normalizar(salvo, inicio), { url, titulo: tituloDe(url, admin) }));
    carregou.current = true;
    // só na primeira montagem
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Navegou (menu, link, voltar): a aba atual acompanha.
  useEffect(() => {
    if (!carregou.current) return;
    const url = caminho + window.location.search;
    setE((v) => (v.abas[v.atual]?.url === url ? v : trocarAtual(v, { url, titulo: tituloDe(url, admin) })));
  }, [caminho, admin]);

  // A tela informou um título próprio (ex.: o nome da planilha): vira o nome da aba.
  useEffect(() => {
    if (!title || trail.length === 0) return;
    setE((v) => (v.abas[v.atual] && v.abas[v.atual].titulo !== title ? trocarAtual(v, { ...v.abas[v.atual], titulo: title }) : v));
  }, [title, trail]);

  useEffect(() => {
    if (!carregou.current) return;
    try { localStorage.setItem(CHAVE, JSON.stringify(e)); } catch {}
  }, [e]);

  const novaAba = useCallback((url: string) => {
    setE((v) => abrirNova(v, { url, titulo: tituloDe(url, admin) }));
    avisarNavegacao(url);
    router.push(url);
  }, [admin, router]);

  useEffect(() => {
    const ouvir = (ev: Event) => { const url = (ev as CustomEvent<{ url: string }>).detail?.url; if (url) novaAba(url); };
    window.addEventListener("v2:nova-aba", ouvir);
    return () => window.removeEventListener("v2:nova-aba", ouvir);
  }, [novaAba]);

  function irPara(i: number) {
    if (i === e.atual) return;
    const alvo = e.abas[i];
    setE({ ...e, atual: i });
    avisarNavegacao(alvo.url);
    router.push(alvo.url);
  }
  function fecharAba(i: number) {
    const n = fechar(e, i, inicio);
    setE(n);
    if (i === e.atual || e.abas.length === 1) { avisarNavegacao(n.abas[n.atual].url); router.push(n.abas[n.atual].url); }
  }

  return (
    <div role="tablist" aria-label="Abas abertas" className="flex min-h-10 shrink-0 items-end gap-0.5 overflow-x-auto border-b border-[var(--v2-linha)] bg-[var(--v2-fundo)] px-3.5 pt-2">
      {e.abas.map((a, i) => {
        const on = i === e.atual;
        return (
          <div key={i} className={`group flex max-w-[220px] items-center gap-1 rounded-t-[10px] border border-b-0 ${on ? "-mb-px border-[var(--v2-linha)] bg-[var(--v2-sup)] text-[var(--v2-tinta)]" : "border-transparent text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)]"}`}>
            <button type="button" role="tab" aria-selected={on} onClick={() => irPara(i)} onAuxClick={(ev) => { if (ev.button === 1) fecharAba(i); }} title={a.titulo}
              className="flex min-w-0 items-center gap-1.5 py-[7px] pl-3 pr-1 text-left font-medium">
              {(() => { const ic = itemDoCaminho(a.url.split("?")[0], admin)?.item.icone; return ic ? <span className={`shrink-0 ${on ? "text-[var(--v2-tinta)]" : "text-[var(--v2-fraco)]"}`}><Icone nome={ic} tamanho={14} /></span> : null; })()}
              <span className="truncate">{a.titulo}</span>
            </button>
            {e.abas.length > 1 && (
              <button type="button" onClick={() => fecharAba(i)} aria-label={`Fechar aba ${a.titulo}`} title="Fechar aba"
                className="mr-1.5 grid h-5 w-5 shrink-0 place-items-center rounded-md text-[var(--v2-fraco)] hover:bg-[var(--v2-linha)] hover:text-[var(--v2-tinta)]">×</button>
            )}
          </div>
        );
      })}
      <button type="button" onClick={() => novaAba("/v2")} aria-label="Nova aba" title="Nova aba"
        className="mb-1 ml-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)] hover:text-[var(--v2-tinta)]">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      </button>
    </div>
  );
}
