"use client";

// Casca da V2: menu lateral recolhível (236 px / 64 px), topo com título e menu da conta.
// Só o conteúdo central rola. A escolha de recolher o menu fica guardada neste navegador.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import BarraProgresso, { useNavegando } from "@/components/v2/ProgressoV2";
import { ToastProvider } from "@/components/Toast";
import { TitleProvider, useTitle } from "@/components/TitleContext";
import { DialogProvider } from "@/components/Dialog";
import { logout } from "@/app/(app)/logout-action";
import Icone from "@/components/v2/Icone";
import { menuDo, itemDoCaminho } from "@/components/v2/nav";
import BuscaV2 from "@/components/v2/BuscaV2";
import SinoV2 from "@/components/v2/SinoV2";
import AbasV2 from "@/components/v2/AbasV2";
import { lembrar } from "@/components/v2/lembrar";
import Dica from "@/components/v2/Dica";
import Avatar from "@/components/v2/Avatar";
import { ACENTOS, PADRAO, type Preferencias } from "@/lib/v2-aparencia";
import FaixaMetas, { type FaixaMeta } from "@/components/v2/FaixaMetas";



// Título do topo: o da tela, quando ela informa (ex.: o nome da planilha, com a trilha de volta),
// senão o item do menu. Links da trilha que apontam para telas que já existem na V2 ficam na V2.
const NA_V2 = /^\/(bases|correcoes)(\/|$|\?)/;
function TituloV2({ grupo, titulo }: { grupo: string; titulo: string }) {
  const { title, trail, saved } = useTitle();
  const temTrilha = trail.length > 0;
  return (
    <>
      <div className="flex min-w-0 items-center gap-1 text-[11px] text-[var(--v2-fraco)]">
        {temTrilha
          ? trail.map((t, i) => (
              <span key={i} className="flex min-w-0 items-center gap-1">
                {i > 0 && <span aria-hidden="true">›</span>}
                {t.href ? (
                  <Link href={NA_V2.test(t.href) ? `/v2${t.href}` : t.href} className="truncate hover:text-[var(--v2-tinta)] hover:underline">{t.label}</Link>
                ) : (
                  <span className="truncate">{t.label}</span>
                )}
              </span>
            ))
          : grupo}
      </div>
      <h1 className="flex min-w-0 items-center gap-2 truncate text-[16px] font-semibold text-[var(--v2-tinta)]">
        <span className="truncate">{temTrilha && title ? title : titulo}</span>
        {temTrilha && saved && (
          <span className={`shrink-0 text-[11px] font-normal ${saved.state === "error" ? "text-[var(--v2-vermelho)]" : "text-[var(--v2-fraco)]"}`}>
            {saved.state === "saving" ? "Salvando…" : saved.state === "error" ? "Erro ao salvar" : `Salvo às ${new Date(saved.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`}
          </span>
        )}
      </h1>
    </>
  );
}

export default function V2Shell({
  user,
  admin,
  metas = [],
  menuRecolhido = false,
  faixaRecolhida = false,
  userId = "",
  pref = PADRAO,
  children,
}: {
  user: { name?: string | null; email?: string | null };
  admin: boolean;
  metas?: FaixaMeta[];
  menuRecolhido?: boolean;
  faixaRecolhida?: boolean;
  userId?: string;
  pref?: Preferencias;
  children: React.ReactNode;
}) {
  const caminho = usePathname() || "/v2";
  const indo = useNavegando();
  const [recolhido, setRecolhido] = useState(menuRecolhido);
  const [contaAberta, setContaAberta] = useState(false);
  const contaRef = useRef<HTMLDivElement>(null);
  const nome = user.name || user.email || "Você";
  const atual = itemDoCaminho(indo ? indo.split("?")[0] : caminho, admin);
  // Tema claro/escuro: o mesmo da V1 (classe .dark no <html>, guardada em localStorage "tema").
  const [escuro, setEscuro] = useState(false);
  useEffect(() => {
    setEscuro(document.documentElement.classList.contains("dark"));
    lembrar("v2_modo", true); // links das telas reaproveitadas da V1 ficam na V2 (ver auth.config)
  }, []);
  function alternarTema() {
    const v = !escuro;
    setEscuro(v);
    document.documentElement.classList.toggle("dark", v);
    try { localStorage.setItem("tema", v ? "escuro" : "claro"); } catch {}
  }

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
    <TitleProvider>
    <ToastProvider>
      <DialogProvider>
        <div
          className={`v2 v2-dens-${pref.densidade} fixed inset-0 flex overflow-hidden bg-[var(--v2-fundo)] text-[13.5px] text-[var(--v2-texto)]`}
          style={{
            ...(ACENTOS[pref.acento] ? ({ "--v2-pri": ACENTOS[pref.acento], "--v2-pri-suave": `color-mix(in srgb, ${ACENTOS[pref.acento]} 14%, var(--v2-sup))` } as React.CSSProperties) : {}),
            ...(pref.texto !== "m" ? { zoom: pref.texto === "p" ? 0.92 : 1.08 } : {}),
          }}
        >
          <BarraProgresso ativo={!!indo} />
          <aside
            className={`flex shrink-0 flex-col border-r border-[var(--v2-linha)] bg-[var(--v2-sup)] transition-[width] duration-200 ${recolhido ? "w-16" : "w-[236px]"}`}
            aria-label="Menu principal"
          >
            <div className={`flex h-[62px] items-center gap-2.5 border-b border-[var(--v2-linha)] ${recolhido ? "justify-center px-2" : "px-4"}`}>
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--v2-pri)] text-sm font-bold text-[var(--v2-pri-txt)]">S</span>
              {!recolhido && (
                <span className="leading-tight">
                  <b className="block text-[13.5px] text-[var(--v2-tinta)]">SASI</b>
                  <span className="block text-[10px] uppercase tracking-[0.08em] text-[var(--v2-fraco)]">LDR Hub V2</span>
                </span>
              )}
            </div>
            <nav className={`flex-1 overflow-y-auto ${recolhido ? "px-2.5 py-3" : "px-3 py-3"}`}>
              {menuDo(admin).map((g, gi) => (
                <div key={g.grupo}>
                  {recolhido ? (
                    gi > 0 && <div className="mx-2 my-2.5 h-px bg-[var(--v2-linha)]" />
                  ) : (
                    <div className="px-2.5 pb-1.5 pt-3 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--v2-fraco)]">{g.grupo}</div>
                  )}
                  {g.itens.map((i) => {
                    const ativo = atual?.item.slug === i.slug;
                    const link = (
                      <Link
                        key={i.slug || "inicio"}
                        href={`/v2${i.slug ? "/" + i.slug : ""}`}
                        aria-label={recolhido ? i.titulo : undefined}
                        aria-current={ativo ? "page" : undefined}
                        onClick={(ev) => {
                          // Ctrl/Cmd+clique: abre o item numa aba nova da V2 (como na maquete).
                          if (ev.ctrlKey || ev.metaKey) {
                            ev.preventDefault();
                            window.dispatchEvent(new CustomEvent("v2:nova-aba", { detail: { url: `/v2${i.slug ? "/" + i.slug : ""}` } }));
                          }
                        }}
                        className={`my-0.5 flex items-center gap-2.5 rounded-[10px] font-medium transition ${recolhido ? "mx-auto h-[42px] w-11 justify-center" : "px-2.5 py-2"} ${ativo ? "bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)] hover:text-[var(--v2-tinta)]"}`}
                      >
                        <Icone nome={i.icone} />
                        {!recolhido && <span className="truncate">{i.titulo}</span>}
                      </Link>
                    );
                    return recolhido ? <Dica key={i.slug || "inicio"} texto={i.titulo}>{link}</Dica> : link;
                  })}
                </div>
              ))}
            </nav>
          </aside>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <AbasV2 admin={admin} />
            <header className="flex h-[62px] shrink-0 items-center gap-3 border-b border-[var(--v2-linha)] bg-[var(--v2-sup)] px-4">
              <button
                type="button"
                onClick={alternarMenu}
                aria-label={recolhido ? "Abrir o menu" : "Recolher o menu"}
                title={recolhido ? "Abrir o menu" : "Recolher o menu"}
                className="grid h-9 w-9 place-items-center rounded-lg text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)] hover:text-[var(--v2-tinta)]"
              >
                <Icone nome="menu" />
              </button>
              <div className="min-w-0 leading-tight">
                <TituloV2 grupo={atual?.grupo || "V2"} titulo={atual?.item.titulo || "LDR Hub V2"} />
              </div>
              <span className="flex-1" />
              <BuscaV2 admin={admin} />
              <SinoV2 />
              <div className="relative" ref={contaRef}>
                <button
                  type="button"
                  onClick={() => setContaAberta((v) => !v)}
                  aria-haspopup="menu"
                  aria-expanded={contaAberta}
                  aria-label={`Sua conta: ${nome}`}
                  title={nome}
                  className="rounded-full ring-2 ring-[var(--v2-sup)] ring-offset-1 ring-offset-[var(--v2-linha)]"
                >
                  <Avatar a={{ userId, nome, ...pref }} tamanho={36} />
                </button>
                {contaAberta && (
                  <div role="menu" aria-label="Sua conta" className="absolute right-0 top-11 z-50 w-64 rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-1.5 shadow-lg">
                    <div className="border-b border-[var(--v2-linha)] px-3 py-2.5">
                      <b className="block truncate text-[var(--v2-tinta)]">{nome}</b>
                      {user.email && <span className="block truncate text-xs text-[var(--v2-mudo)]">{user.email}</span>}
                    </div>
                    <Link role="menuitem" href="/v2/configuracoes" onClick={() => setContaAberta(false)} className="mt-1 flex items-center gap-2.5 rounded-lg px-3 py-2 text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)] hover:text-[var(--v2-tinta)]">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>Configurações
                    </Link>
                    <Link role="menuitem" href="/v2/configuracoes?aba=aparencia" onClick={() => setContaAberta(false)} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)] hover:text-[var(--v2-tinta)]">
                      <Icone nome="olho" tamanho={17} />Aparência
                    </Link>
                    <Link role="menuitem" href="/dashboard" onClick={() => lembrar("v2_modo", false)} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)] hover:text-[var(--v2-tinta)]">
                      <Icone nome="voltar" tamanho={17} />Abrir a V1
                    </Link>
                    <button role="menuitem" type="button" onClick={alternarTema} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)] hover:text-[var(--v2-tinta)]">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">{escuro ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4 12H2m20 0h-2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19" /></> : <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />}</svg>
                      {escuro ? "Tema claro" : "Tema escuro"}
                    </button>
                    <form action={logout}>
                      <button role="menuitem" type="submit" className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[var(--v2-vermelho)] hover:bg-[var(--v2-vermelho-suave)]">
                        <Icone nome="sair" tamanho={17} />Sair
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </header>
            <FaixaMetas metas={metas} recolhidaInicial={faixaRecolhida} />
            <main aria-busy={!!indo} className={`min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-6 transition-opacity duration-150 ${indo ? "opacity-60" : ""}`}>{children}</main>
          </div>
        </div>
      </DialogProvider>
    </ToastProvider>
    </TitleProvider>
  );
}
