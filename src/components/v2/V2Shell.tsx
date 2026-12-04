"use client";

// Casca da V2: menu lateral recolhível (236 px / 64 px), topo com título e menu da conta.
// Só o conteúdo central rola. A escolha de recolher o menu fica guardada neste navegador.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ToastProvider } from "@/components/Toast";
import { DialogProvider } from "@/components/Dialog";
import { logout } from "@/app/(app)/logout-action";
import Icone from "@/components/v2/Icone";
import { menuDo, itemDoCaminho } from "@/components/v2/nav";
import BuscaV2 from "@/components/v2/BuscaV2";
import { lembrar } from "@/components/v2/lembrar";
import FaixaMetas, { type FaixaMeta } from "@/components/v2/FaixaMetas";


function iniciais(nome: string) {
  const p = nome.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] || "?") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}

export default function V2Shell({
  user,
  admin,
  metas = [],
  menuRecolhido = false,
  faixaRecolhida = false,
  children,
}: {
  user: { name?: string | null; email?: string | null };
  admin: boolean;
  metas?: FaixaMeta[];
  menuRecolhido?: boolean;
  faixaRecolhida?: boolean;
  children: React.ReactNode;
}) {
  const caminho = usePathname() || "/v2";
  const [recolhido, setRecolhido] = useState(menuRecolhido);
  const [contaAberta, setContaAberta] = useState(false);
  const contaRef = useRef<HTMLDivElement>(null);
  const nome = user.name || user.email || "Você";
  const atual = itemDoCaminho(caminho, admin);

  function alternarMenu() {
    setRecolhido((v) => {
      lembrar("v2_menu", !v);
      return !v;
    });
  }

  // Menu da conta fecha com Esc ou clique fora.
  useEffect(() => {
    if (!contaAberta) return;
    const fora = (e: MouseEvent) => { if (!contaRef.current?.contains(e.target as Node)) setContaAberta(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setContaAberta(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [contaAberta]);

  return (
    <ToastProvider>
      <DialogProvider>
        <div className="fixed inset-0 flex overflow-hidden bg-[#f7f8fa] text-[13.5px] text-slate-700">
          <aside
            className={`flex shrink-0 flex-col border-r border-[#e9edf3] bg-white transition-[width] duration-200 ${recolhido ? "w-16" : "w-[236px]"}`}
            aria-label="Menu principal"
          >
            <div className={`flex h-[62px] items-center gap-2.5 border-b border-[#e9edf3] ${recolhido ? "justify-center px-2" : "px-4"}`}>
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#0d2149] text-sm font-bold text-white">S</span>
              {!recolhido && (
                <span className="leading-tight">
                  <b className="block text-[13.5px] text-[#0d2149]">SASI</b>
                  <span className="block text-[10px] uppercase tracking-[0.08em] text-slate-400">LDR Hub V2</span>
                </span>
              )}
            </div>
            <nav className={`flex-1 overflow-y-auto ${recolhido ? "px-2.5 py-3" : "px-3 py-3"}`}>
              {menuDo(admin).map((g, gi) => (
                <div key={g.grupo}>
                  {recolhido ? (
                    gi > 0 && <div className="mx-2 my-2.5 h-px bg-[#e9edf3]" />
                  ) : (
                    <div className="px-2.5 pb-1.5 pt-3 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">{g.grupo}</div>
                  )}
                  {g.itens.map((i) => {
                    const ativo = atual?.item.slug === i.slug;
                    return (
                      <Link
                        key={i.slug || "inicio"}
                        href={`/v2${i.slug ? "/" + i.slug : ""}`}
                        title={recolhido ? i.titulo : undefined}
                        aria-current={ativo ? "page" : undefined}
                        className={`my-0.5 flex items-center gap-2.5 rounded-[10px] font-medium transition ${recolhido ? "mx-auto h-[42px] w-11 justify-center" : "px-2.5 py-2"} ${ativo ? "bg-[#0d2149] text-white" : "text-slate-500 hover:bg-slate-100 hover:text-[#0d2149]"}`}
                      >
                        <Icone nome={i.icone} />
                        {!recolhido && <span className="truncate">{i.titulo}</span>}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>
          </aside>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <header className="flex h-[62px] shrink-0 items-center gap-3 border-b border-[#e9edf3] bg-white px-4">
              <button
                type="button"
                onClick={alternarMenu}
                aria-label={recolhido ? "Abrir o menu" : "Recolher o menu"}
                title={recolhido ? "Abrir o menu" : "Recolher o menu"}
                className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#0d2149]"
              >
                <Icone nome="menu" />
              </button>
              <div className="min-w-0 leading-tight">
                <div className="text-[11px] text-slate-400">{atual?.grupo || "V2"}</div>
                <h1 className="truncate text-[16px] font-semibold text-[#0d2149]">{atual?.item.titulo || "LDR Hub V2"}</h1>
              </div>
              <span className="flex-1" />
              <BuscaV2 admin={admin} />
              <div className="relative" ref={contaRef}>
                <button
                  type="button"
                  onClick={() => setContaAberta((v) => !v)}
                  aria-haspopup="menu"
                  aria-expanded={contaAberta}
                  aria-label={`Sua conta: ${nome}`}
                  title={nome}
                  className="grid h-9 w-9 place-items-center rounded-full bg-[#0d2149] text-[12.5px] font-bold text-white ring-2 ring-white ring-offset-1 ring-offset-[#e9edf3]"
                >
                  {iniciais(nome)}
                </button>
                {contaAberta && (
                  <div role="menu" aria-label="Sua conta" className="absolute right-0 top-11 z-50 w-64 rounded-[14px] border border-[#e9edf3] bg-white p-1.5 shadow-lg">
                    <div className="border-b border-[#e9edf3] px-3 py-2.5">
                      <b className="block truncate text-[#0d2149]">{nome}</b>
                      {user.email && <span className="block truncate text-xs text-slate-500">{user.email}</span>}
                    </div>
                    <Link role="menuitem" href="/dashboard" className="mt-1 flex items-center gap-2.5 rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-100 hover:text-[#0d2149]">
                      <Icone nome="voltar" tamanho={17} />Abrir a V1
                    </Link>
                    <form action={logout}>
                      <button role="menuitem" type="submit" className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-red-600 hover:bg-red-50">
                        <Icone nome="sair" tamanho={17} />Sair
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </header>
            <FaixaMetas metas={metas} recolhidaInicial={faixaRecolhida} />
            <main className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-6">{children}</main>
          </div>
        </div>
      </DialogProvider>
    </ToastProvider>
  );
}
