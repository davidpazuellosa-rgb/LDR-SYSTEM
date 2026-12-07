"use client";

// Botão "Verificar integridade" da auditoria (V2): confere a corrente de hashes no servidor.
import { useState } from "react";
import { apiPath } from "@/lib/path";

export default function VerificarAuditoria() {
  const [r, setR] = useState<{ ok: boolean; total: number; motivo: string | null } | null>(null);
  const [rodando, setRodando] = useState(false);
  async function verificar() {
    setRodando(true);
    const x = await fetch(apiPath("/api/auditoria/verificar"), { method: "POST" }).then((y) => y.json()).catch(() => null);
    setRodando(false);
    setR(x ? { ok: !!x.ok, total: x.cadeia?.total ?? x.total ?? 0, motivo: x.cadeia?.motivo ?? x.motivo ?? (x.ok ? null : "os arquivos mensais não conferem") } : { ok: false, total: 0, motivo: "Não foi possível verificar agora." });
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2.5">
      {r && <span role="status" className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${r.ok ? "bg-[var(--v2-verde-suave)] text-[var(--v2-verde)]" : "bg-[var(--v2-vermelho-suave)] text-[var(--v2-vermelho)]"}`}>{r.ok ? `Íntegra · ${r.total.toLocaleString("pt-BR")} registros conferidos` : `Problema: ${r.motivo || "a corrente quebrou"}`}</span>}
      <button type="button" onClick={verificar} disabled={rodando} className="inline-flex h-[38px] items-center rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)] disabled:opacity-50">{rodando ? "Verificando…" : "Verificar integridade"}</button>
    </span>
  );
}
