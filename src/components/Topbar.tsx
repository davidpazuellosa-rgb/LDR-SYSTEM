"use client";

import { useEffect, useRef, useState } from "react";
import ThemeToggle from "@/components/ThemeToggle";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/app/(app)/logout-action";
import { useTitle, type SavedStatus } from "@/components/TitleContext";

// Indicador discreto de salvamento ao lado do título (estilo Google Docs).
function SavedBadge({ saved }: { saved: NonNullable<SavedStatus> }) {
  if (saved.state === "saving") {
    return <span className="shrink-0 whitespace-nowrap text-xs text-slate-400">Salvando…</span>;
  }
  if (saved.state === "error") {
    return (
      <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-amber-600">
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 8v5M12 16.5v.5" strokeLinecap="round" />
          <path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" strokeLinejoin="round" />
        </svg>
        Falha ao salvar
      </span>
    );
  }
  const d = new Date(saved.at);
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const data = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
  return (
    <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-slate-400">
      <svg className="h-3.5 w-3.5 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="m5 13 4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Salvo às {hora} · {data}
    </span>
  );
}

const ROUTE_LABELS: Record<string, string> = {
  "/dashboard": "Visão geral",
  "/minhas-metas": "Minhas Metas",
  "/bases": "Bases de Dados",
  "/correcoes": "Correção de Contatos",
  "/historico-correcoes": "Histórico de Correções",
  "/relatorios": "Relatórios",
  "/configuracoes": "Configurações",
  "/auditoria": "Auditoria",
};

function fallbackTitle(pathname: string) {
  if (ROUTE_LABELS[pathname]) return ROUTE_LABELS[pathname];
  const hit = Object.keys(ROUTE_LABELS).find((r) => pathname.startsWith(r));
  return hit ? ROUTE_LABELS[hit] : "Console";
}

function initials(name?: string | null, email?: string | null) {
  const src = (name || email || "U").trim();
  const parts = src.split(/[\s@.]+/).filter(Boolean);
  const a = parts[0]?.[0] || "U";
  const b = parts[1]?.[0] || "";
  return (a + b).toUpperCase();
}

// Cartão do usuário: clicar abre o menu com "Minhas informações" e "Sair".
function UserMenu({ user, v2 }: { user: { name?: string | null; email?: string | null }; v2?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const fora = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition hover:bg-slate-100"
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-sm font-semibold text-white">
          {initials(user.name, user.email)}
        </div>
        <div className="hidden min-w-0 leading-tight sm:block">
          <div className="truncate text-sm font-semibold text-slate-800">{user.name || "Usuário"}</div>
          <div className="truncate text-xs text-slate-400">{user.email}</div>
        </div>
        <svg className="hidden h-3.5 w-3.5 shrink-0 text-slate-400 sm:block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          <Link
            href="/configuracoes"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50"
          >
            <svg className="h-4 w-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="12" cy="8" r="4" /><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" strokeLinecap="round" />
            </svg>
            Minhas informações
          </Link>
          {v2 && (
            <Link
              href="/v2"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M15 10l5 5-5 5M4 4v7a4 4 0 0 0 4 4h12" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Abrir a V2
            </Link>
          )}
          <form action={logout}>
            <button type="submit" role="menuitem" className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-red-50 hover:text-red-600">
              <svg className="h-4 w-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M15 12H4m0 0 4-4m-4 4 4 4" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M9 4h7a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Sair
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export default function Topbar({
  user,
  onToggle,
  v2,
}: {
  user: { name?: string | null; email?: string | null };
  v2?: boolean;
  onToggle: () => void;
}) {
  const pathname = usePathname();
  const { title, trail, saved } = useTitle();
  const pageTitle = title || fallbackTitle(pathname);

  return (
    <header className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
      {/* Esquerda: toggle + breadcrumb + título */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          onClick={onToggle}
          aria-label="Recolher menu"
          className="shrink-0 rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <path d="M9 4v16" />
          </svg>
        </button>
        <div className="min-w-0">
          {trail.length > 0 && (
            <nav aria-label="Você está em" className="flex items-center gap-1.5 text-sm">
              {trail.map((t, i) => (
                <span key={i} className="flex min-w-0 items-center gap-1.5">
                  {i > 0 && <span className="text-slate-300">›</span>}
                  {t.href ? (
                    <Link href={t.href} className="truncate font-medium text-indigo-600 hover:underline">{t.label}</Link>
                  ) : (
                    <span className="truncate text-slate-500">{t.label}</span>
                  )}
                </span>
              ))}
            </nav>
          )}
          <div className="flex items-baseline gap-3">
            <h1 className="truncate text-2xl font-bold text-slate-900">{pageTitle}</h1>
            {saved && <SavedBadge saved={saved} />}
          </div>
        </div>
      </div>

      {/* Direita: tema e menu do usuário */}
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <ThemeToggle />

        <div className="mx-1 hidden h-8 w-px bg-slate-200 sm:block" />

        <UserMenu user={user} v2={v2} />
      </div>
    </header>
  );
}
