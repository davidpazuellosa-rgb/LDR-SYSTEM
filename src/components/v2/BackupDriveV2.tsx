"use client";

// Configurações › Integrações › Google Drive · backup (V2, admin): situação, últimas cópias e
// "Fazer backup agora". Mostra o que falta configurar quando a conta de serviço ainda não existe.
import { useCallback, useEffect, useState } from "react";
import { apiPath } from "@/lib/path";
import { useToast } from "@/components/Toast";
import type { Execucao } from "@/lib/drive-backup";

type Dados = { configurado: boolean; conta: string | null; guarda: number; execucoes: Execucao[] };
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const mb = (b: number | null) => (b == null ? "" : b > 1048576 ? `${(b / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export default function BackupDriveV2() {
  const toast = useToast();
  const [d, setD] = useState<Dados | null>(null);
  const [rodando, setRodando] = useState(false);
  const carregar = useCallback(async () => {
    const r = await fetch(apiPath("/api/v2/backup")).catch(() => null);
    if (r?.ok) setD(await r.json());
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  async function agora() {
    setRodando(true);
    const r = await fetch(apiPath("/api/v2/backup"), { method: "POST" }).catch(() => null);
    const x = await r?.json().catch(() => ({}));
    setRodando(false);
    if (r?.ok) toast.success("Backup feito.", `${x.planilhas} planilhas · ${(x.linhas ?? 0).toLocaleString("pt-BR")} linhas`);
    else toast.error("O backup não foi feito.", x?.erro || "Tente de novo.");
    carregar();
  }
  if (!d) return <p className="py-6 text-center text-[var(--v2-fraco)]">Carregando…</p>;
  const ult = d.execucoes[0], ultOk = d.execucoes.find((e) => e.ok);
  const sit = !d.configurado ? ["Falta configurar", "bg-[var(--v2-ambar-suave)] text-[var(--v2-ambar)]"] : ult && !ult.ok ? ["Com erro", "bg-[var(--v2-vermelho-suave)] text-[var(--v2-vermelho)]"] : ["Funcionando", "bg-[var(--v2-verde-suave)] text-[var(--v2-verde)]"];
  return (
    <section className="rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-[18px]">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-[var(--v2-pri-suave)] text-[var(--v2-tinta)]"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v4h16v-4" /></svg></span>
        <div className="min-w-0 flex-1"><b className="block font-semibold text-[var(--v2-tinta)]">Google Drive · backup</b><small className="text-[var(--v2-mudo)]">Cópia diária das planilhas no Drive compartilhado (Comercial › LDR), às 3h. Guarda {d.guarda} dias.</small></div>
        <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${sit[1]}`}>{sit[0]}</span>
        <button type="button" onClick={agora} disabled={rodando || !d.configurado} className="inline-flex h-[38px] items-center gap-2 rounded-[10px] border border-[var(--v2-linha)] px-3.5 font-medium text-[var(--v2-texto)] hover:border-[var(--v2-fraco)] disabled:opacity-50">{rodando ? "Fazendo backup…" : "Fazer backup agora"}</button>
      </div>
      {!d.configurado ? (
        <p className="mt-3 rounded-[12px] bg-[var(--v2-ambar-suave)] px-4 py-3 text-[13px] text-[var(--v2-texto)]">Falta a conta de serviço do Google e a pasta de destino. Quando estiverem prontas, o backup passa a rodar sozinho toda madrugada.</p>
      ) : (
        <div className="mt-3 text-[12.5px] text-[var(--v2-mudo)]">
          {ultOk ? <>Último backup: <b className="text-[var(--v2-tinta)]">{quando(ultOk.em)}</b> · {ultOk.planilhas} planilhas · {(ultOk.linhas ?? 0).toLocaleString("pt-BR")} linhas · {mb(ultOk.bytes)}{ultOk.link && <> · <a href={ultOk.link} target="_blank" rel="noreferrer" className="text-[var(--v2-tinta)] underline">abrir no Drive</a></>}</> : "Nenhum backup ainda."}
          {d.conta && <span className="block text-[var(--v2-fraco)]">Conta de serviço: {d.conta}</span>}
        </div>
      )}
      {d.execucoes.length > 0 && (
        <ul className="mt-3 border-t border-[var(--v2-linha)] pt-2">
          {d.execucoes.slice(0, 6).map((e) => (
            <li key={e.id} className="flex items-center gap-2.5 py-1 text-[12.5px]">
              <i className={`h-2 w-2 shrink-0 rounded-full ${e.ok ? "bg-[var(--v2-verde)]" : "bg-[var(--v2-vermelho)]"}`} />
              <span className="w-24 shrink-0 text-[var(--v2-mudo)]">{quando(e.em)}</span>
              <span className="w-20 shrink-0 text-[var(--v2-fraco)]">{e.origem === "manual" ? "na hora" : "agendado"}</span>
              <span className="min-w-0 flex-1 truncate text-[var(--v2-texto)]">{e.ok ? e.arquivo : e.erro}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
