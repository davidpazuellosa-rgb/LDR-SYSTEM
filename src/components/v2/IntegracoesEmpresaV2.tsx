"use client";

// Configurações › Integrações › Da empresa (V2, admin), como na maquete: tabela com para que serve,
// situação, última execução, "Ver erros" e "Sincronizar". O backup no Drive fica no painel abaixo.
import { Fragment, useCallback, useEffect, useState } from "react";
import { apiPath } from "@/lib/path";
import { useToast } from "@/components/Toast";
import type { Integracao } from "@/lib/v2-integracoes";

const SIT = { ok: ["Funcionando", "bg-[var(--v2-verde-suave)] text-[var(--v2-verde)]"], erro: ["Com erro", "bg-[var(--v2-vermelho-suave)] text-[var(--v2-vermelho)]"], off: ["Desligada", "bg-[var(--v2-hover)] text-[var(--v2-mudo)]"] } as const;
const quando = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const btn = "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--v2-linha)] px-3 text-[12.5px] font-medium text-[var(--v2-texto)] hover:border-[var(--v2-fraco)] disabled:opacity-50";
const IC: Record<string, React.ReactNode> = {
  hub: <path d="M9 7V3M15 7V3M7 7h10v4a5 5 0 0 1-10 0zM12 16v5" />,
  aab: <path d="M7 7h11l-3-3M17 17H6l3 3" />,
  mail: <><path d="M4 6h16v12H4z" /><path d="m4 7 8 6 8-6" /></>,
};

export default function IntegracoesEmpresaV2() {
  const toast = useToast();
  const [l, setL] = useState<Integracao[] | null>(null);
  const [erros, setErros] = useState<string | null>(null);
  const [rodando, setRodando] = useState<string | null>(null);
  const carregar = useCallback(async () => {
    const r = await fetch(apiPath("/api/v2/integracoes")).catch(() => null);
    if (r?.ok) setL((await r.json()).integracoes);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  async function sincronizar(i: Integracao) {
    setRodando(i.id);
    const r = await fetch(apiPath("/api/v2/integracoes"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: i.id }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    setRodando(null);
    if (r?.ok) toast.success(`${i.nome} sincronizado.`, d?.detalhe || undefined);
    else toast.error(`${i.nome} não sincronizou.`, d?.detalhe || d?.error || "");
    carregar();
  }
  if (!l) return <p className="py-6 text-center text-[var(--v2-fraco)]">Carregando integrações…</p>;
  return (
    <section className="overflow-x-auto rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)]">
      <table className="v2-tabela w-full text-left">
        <thead><tr>{["Integração", "Para que serve", "Situação", "Última execução", ""].map((t, i) => <th key={i} className="whitespace-nowrap border-b border-[var(--v2-linha)] px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--v2-fraco)]">{t}</th>)}</tr></thead>
        <tbody>
          {l.map((i) => (
            <Fragment key={i.id}>
              <tr className={`border-b border-[var(--v2-linha)] last:border-0 ${i.situacao === "erro" ? "shadow-[inset_3px_0_var(--v2-vermelho)]" : ""}`}>
                <td className="px-3 py-2.5"><span className="flex items-center gap-2.5"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] bg-[var(--v2-pri-suave)] text-[var(--v2-tinta)]"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{IC[i.id]}</svg></span><span><b className="block font-semibold text-[var(--v2-tinta)]">{i.nome}</b><small className="text-[var(--v2-fraco)]">{i.detalhe}</small></span></span></td>
                <td className="px-3 py-2.5 text-[var(--v2-mudo)]">{i.para}</td>
                <td className="px-3 py-2.5"><span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${SIT[i.situacao][1]}`}>{SIT[i.situacao][0]}</span></td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[var(--v2-mudo)]">{quando(i.ultima)}<small className="block text-[var(--v2-fraco)]">{i.quando === "na hora" ? "a cada envio" : `todo dia, ${i.quando}`}</small></td>
                <td className="px-3 py-2.5 text-right">
                  <span className="inline-flex gap-1.5">
                    {i.erros.length > 0 && <button type="button" className={btn} aria-expanded={erros === i.id} onClick={() => setErros(erros === i.id ? null : i.id)}>Ver erros</button>}
                    {i.podeSincronizar && <button type="button" className={btn} disabled={rodando !== null} onClick={() => sincronizar(i)}>{rodando === i.id ? "Sincronizando…" : "Sincronizar"}</button>}
                  </span>
                </td>
              </tr>
              {erros === i.id && (
                <tr className="border-b border-[var(--v2-linha)] bg-[var(--v2-hover)]"><td colSpan={5} className="px-4 py-2.5">
                  {i.erros.map((e, n) => <div key={n} className="flex gap-3 py-1 text-[12.5px]"><span className="w-24 shrink-0 text-[var(--v2-mudo)]">{quando(e.em)}</span><span className="text-[var(--v2-texto)]">{e.detalhe}</span></div>)}
                </td></tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </section>
  );
}
