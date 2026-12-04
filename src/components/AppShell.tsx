"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import Topbar from "@/components/Topbar";
import { TitleProvider } from "@/components/TitleContext";
import { ToastProvider } from "@/components/Toast";
import { DialogProvider } from "@/components/Dialog";
import SystemAssistant from "@/components/SystemAssistant";
import SuggestionButton from "@/components/SuggestionButton";
import AtualizacaoBanner from "@/components/AtualizacaoBanner";

export default function AppShell({
  user,
  role,
  badges,
  v2,
  children,
}: {
  user: { name?: string | null; email?: string | null };
  role: string;
  v2?: boolean;
  badges: { bases: number; pending: number; sugestoes: number; metasStatus: "ok" | "risco" | "atrasado" | null; metaNova: boolean };
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  // Quem não está liberado para a V2 não fica preso no "modo V2" (cookie usado pelo middleware).
  useEffect(() => {
    if (!v2) document.cookie = "v2_modo=0; path=/; max-age=31536000; samesite=lax";
  }, [v2]);

  // Ao entrar numa planilha (/bases/[id]) recolhe a sidebar para dar mais espaço;
  // fora dela volta expandida. O botão de alternar continua funcionando.
  useEffect(() => {
    setCollapsed(/^\/bases\/[^/]+/.test(pathname));
  }, [pathname]);

  return (
    <TitleProvider>
      <ToastProvider>
      <DialogProvider>
      {/* Shell preso à viewport: a sidebar e o topo NUNCA rolam;
          apenas a área central (<main>) tem rolagem própria. */}
      <div className="fixed inset-0 flex overflow-hidden bg-page">
        <Sidebar collapsed={collapsed} badges={badges} role={role} />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <Topbar user={user} v2={v2} onToggle={() => setCollapsed((v) => !v)} />
          <main className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">{children}</main>
        </div>
        <SystemAssistant />
        <SuggestionButton />
        <AtualizacaoBanner />
      </div>
      </DialogProvider>
      </ToastProvider>
    </TitleProvider>
  );
}
