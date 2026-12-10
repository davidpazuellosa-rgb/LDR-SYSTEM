"use client";

// Barra fina no topo enquanto uma página carrega: aparece no instante do clique (link, aba, busca),
// para a pessoa saber que o clique valeu. Some quando a página nova chega.
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

export const IR_PARA = "v2:navegando";
// Quem navega por código (router.push) avisa antes: window.dispatchEvent(new CustomEvent(IR_PARA, { detail: { url } })).
export const avisarNavegacao = (url: string) => window.dispatchEvent(new CustomEvent(IR_PARA, { detail: { url } }));

export function useNavegando(): string | null {
  const caminho = usePathname();
  const busca = useSearchParams().toString();
  const [indo, setIndo] = useState<string | null>(null);
  useEffect(() => { setIndo(null); }, [caminho, busca]);
  useEffect(() => {
    const aoClicar = (ev: MouseEvent) => {
      if (ev.defaultPrevented || ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
      const a = (ev.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || !u.pathname.startsWith("/v2")) return;
      if (u.pathname === location.pathname && u.search === location.search) return;
      setIndo(u.pathname + u.search);
    };
    const aoAvisar = (ev: Event) => {
      const url = (ev as CustomEvent<{ url: string }>).detail?.url;
      if (!url) return;
      const u = new URL(url, location.href);
      if (u.pathname === location.pathname && u.search === location.search) return;
      setIndo(u.pathname + u.search);
    };
    document.addEventListener("click", aoClicar, true);
    window.addEventListener(IR_PARA, aoAvisar);
    return () => { document.removeEventListener("click", aoClicar, true); window.removeEventListener(IR_PARA, aoAvisar); };
  }, []);
  // Se algo travar, a barra não fica para sempre.
  useEffect(() => {
    if (!indo) return;
    const t = setTimeout(() => setIndo(null), 20000);
    return () => clearTimeout(t);
  }, [indo]);
  return indo;
}

export default function BarraProgresso({ ativo }: { ativo: boolean }) {
  return (
    <div aria-hidden="true" className={`pointer-events-none fixed inset-x-0 top-0 z-[80] h-[3px] overflow-hidden transition-opacity duration-150 ${ativo ? "opacity-100" : "opacity-0"}`}>
      <div className="v2-barra h-full w-1/3 rounded-full bg-[var(--v2-pri)]" />
    </div>
  );
}
