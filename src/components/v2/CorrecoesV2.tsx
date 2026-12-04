"use client";

// Correções (V2): filtros no topo, fila à esquerda e a ficha do item escolhido à direita.
// Salvar o novo número (ou marcar "não encontrado") tira o item da fila e já abre o próximo.
// Usa as mesmas ações da V1 (PATCH /api/corrections/[id]) — HubSpot e meta continuam iguais.
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { apiPath } from "@/lib/path";
import { useToast } from "@/components/Toast";
import SelectV2 from "@/components/v2/SelectV2";
import type { ItemFila } from "@/lib/correcoes-fila";

// Só os dígitos do telefone; tira o +55 do país quando vem colado junto.
const so = (v: string) => {
  const d = v.replace(/\D/g, "");
  return (d.length > 11 && d.startsWith("55") ? d.slice(2) : d).slice(0, 11);
};
export function mascaraTelefone(v: string): string {
  const d = so(v);
  if (d.length <= 2) return d ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}
const TODOS = "__todos__";
const painel = "rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)]";

export default function CorrecoesV2({ inicial, semCampanha, modoSem, prevendedor }: { inicial: ItemFila[]; semCampanha: number; modoSem: boolean; prevendedor: boolean }) {
  const toast = useToast();
  const [itens, setItens] = useState(inicial);
  const [camp, setCamp] = useState(TODOS);
  const [reg, setReg] = useState(TODOS);
  const [prop, setProp] = useState(TODOS);
  const [selId, setSelId] = useState<string | null>(inicial[0]?.id ?? null);
  const [numero, setNumero] = useState("");
  const [whats, setWhats] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const campoNumero = useRef<HTMLInputElement>(null);

  const opcoes = (f: (i: ItemFila) => string | null) =>
    [{ valor: TODOS, rotulo: "Todas" }, ...[...new Set(itens.map(f).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "pt-BR")).map((v) => ({ valor: v, rotulo: v }))];
  const fila = useMemo(
    () => itens.filter((i) => (camp === TODOS || i.contact.campanha === camp) && (reg === TODOS || (i.contact.regiao || "") === reg) && (prop === TODOS || (i.contact.proprietario || "") === prop)),
    [itens, camp, reg, prop],
  );
  const sel = fila.find((i) => i.id === selId) || fila[0] || null;

  function escolher(id: string) {
    setSelId(id);
    setNumero("");
    setWhats(false);
    requestAnimationFrame(() => campoNumero.current?.focus());
  }
  function tirarDaFila(id: string) {
    const pos = fila.findIndex((i) => i.id === id);
    const proximo = fila[pos + 1] || fila[pos - 1] || null;
    setItens((v) => v.filter((i) => i.id !== id));
    setSelId(proximo?.id ?? null);
    setNumero("");
    setWhats(false);
  }

  async function salvar() {
    if (!sel) return;
    if (so(numero).length < 10) { toast.error("Digite o telefone com DDD.", "Ex.: (79) 3365-1018"); campoNumero.current?.focus(); return; }
    setSalvando(true);
    const r = await fetch(apiPath(`/api/corrections/${sel.id}`), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newValue: numero, hasWhatsapp: whats, institucional: true }),
    }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    setSalvando(false);
    if (!r?.ok) { toast.error("Não foi possível salvar.", d?.hubspot?.error || d?.error || "Tente de novo."); return; }
    toast.success("Telefone corrigido.", d?.hubspot?.ok ? "Atualizado aqui e no HubSpot." : "Atualizado na base.");
    tirarDaFila(sel.id);
  }
  async function naoEncontrado() {
    if (!sel) return;
    setSalvando(true);
    const r = await fetch(apiPath(`/api/corrections/${sel.id}`), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ naoEncontrado: true }) }).catch(() => null);
    setSalvando(false);
    if (!r?.ok) { toast.error("Não foi possível marcar.", "Tente de novo."); return; }
    toast.success("Marcado como número não encontrado.", "Saiu da fila e não conta na meta.");
    tirarDaFila(sel.id);
  }

  const tel = sel ? so(sel.oldValue || "") : "";
  return (
    <div className="mx-auto flex h-full max-w-[1280px] flex-col">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SelectV2 rotulo="Campanha" valor={camp} opcoes={opcoes((i) => i.contact.campanha).map((o) => (o.valor === TODOS ? { ...o, rotulo: "Todas as campanhas" } : o))} aoMudar={setCamp} largura={230} />
        <SelectV2 rotulo="Região" valor={reg} opcoes={opcoes((i) => i.contact.regiao).map((o) => (o.valor === TODOS ? { ...o, rotulo: "Todas as regiões" } : o))} aoMudar={setReg} largura={180} />
        {!prevendedor && <SelectV2 rotulo="Proprietário" valor={prop} opcoes={opcoes((i) => i.contact.proprietario).map((o) => (o.valor === TODOS ? { ...o, rotulo: "Todos os proprietários" } : o))} aoMudar={setProp} largura={220} />}
        <span className="text-[12.5px] text-[var(--v2-mudo)]"><b className="text-[var(--v2-tinta)]">{fila.length}</b> na fila</span>
        <span className="flex-1" />
        {modoSem ? (
          <Link href="/v2/correcoes" className="text-[12.5px] font-semibold text-[var(--v2-tinta)] hover:underline">← Voltar às campanhas ativas</Link>
        ) : semCampanha > 0 ? (
          <Link href="/v2/correcoes?sem=1" className="text-[12.5px] font-semibold text-[var(--v2-tinta)] hover:underline">Ver {semCampanha.toLocaleString("pt-BR")} sem campanha</Link>
        ) : null}
      </div>

      {fila.length === 0 ? (
        <div className={`${painel} p-12 text-center text-[var(--v2-fraco)]`}>Nenhuma correção pendente com esse filtro.</div>
      ) : (
        <div className="grid min-h-0 flex-1 gap-3.5 lg:grid-cols-[340px_minmax(0,1fr)]">
          <ul className={`${painel} v2-lista min-h-0 overflow-y-auto p-1.5`} aria-label="Fila de correções">
            {fila.map((i) => {
              const on = sel?.id === i.id;
              return (
                <li key={i.id}>
                  <button type="button" onClick={() => escolher(i.id)} aria-current={on ? "true" : undefined}
                    className={`flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2.5 text-left ${on ? "bg-[var(--v2-pri-suave)]" : "hover:bg-[var(--v2-hover)]"}`}>
                    <span className="min-w-0 flex-1">
                      <b className="block truncate font-semibold text-[var(--v2-tinta)]">{i.contact.cidade || "Sem cidade"}{i.contact.estado ? ` · ${i.contact.estado}` : ""}</b>
                      <small className="block truncate text-[var(--v2-mudo)]">{[i.oldValue, i.contact.campanha].filter(Boolean).join(" · ")}</small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {sel && (
            <section className={`${painel} min-h-0 overflow-y-auto p-5`} aria-labelledby="cr-titulo">
              <div className="mb-4 flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <h2 id="cr-titulo" className="text-[18px] font-semibold text-[var(--v2-tinta)]">{sel.contact.cidade || "Sem cidade"}{sel.contact.estado ? ` · ${sel.contact.estado}` : ""}</h2>
                  <span className="text-[12.5px] text-[var(--v2-mudo)]">{sel.contact.campanha || "Sem campanha"}</span>
                </div>
                {tel.length >= 10 && (
                  <>
                    <a href={`tel:+55${tel}`} title="Ligar para o número antigo" aria-label="Ligar para o número antigo" className="grid h-9 w-9 place-items-center rounded-[10px] border border-[var(--v2-linha)] text-[var(--v2-tinta)] hover:bg-[var(--v2-hover)]">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L20 13l-2 6a2 2 0 0 1-2 1A16 16 0 0 1 4 6a2 2 0 0 1 1-2Z" /></svg>
                    </a>
                    <a href={`https://wa.me/55${tel}`} target="_blank" rel="noreferrer" title="Abrir no WhatsApp" aria-label="Abrir no WhatsApp" className="grid h-9 w-9 place-items-center rounded-[10px] border border-[var(--v2-linha)] text-[var(--v2-tinta)] hover:bg-[var(--v2-hover)]">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z" /></svg>
                    </a>
                  </>
                )}
              </div>

              <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-y border-[var(--v2-linha)] py-4 sm:grid-cols-3">
                {([["Número antigo", sel.oldValue], ["Motivo", sel.reason], ["Responsável", sel.contact.nomePrefeito], ["Região", sel.contact.regiao], ...(prevendedor ? [] : [["Proprietário", sel.contact.proprietario]])] as [string, string | null][]).map(([k, v]) => (
                  <div key={k} className="min-w-0">
                    <dt className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--v2-fraco)]">{k}</dt>
                    <dd className="truncate text-[var(--v2-texto)]">{v || "—"}</dd>
                  </div>
                ))}
              </dl>

              <h3 className="mb-2 mt-4 font-semibold text-[var(--v2-tinta)]">Novo número</h3>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex h-11 min-w-[220px] flex-1 items-center gap-2 rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3 focus-within:border-[var(--v2-pri)]">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true" className="text-[var(--v2-fraco)]"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L20 13l-2 6a2 2 0 0 1-2 1A16 16 0 0 1 4 6a2 2 0 0 1 1-2Z" /></svg>
                  <input ref={campoNumero} type="tel" inputMode="numeric" value={numero} onChange={(e) => setNumero(mascaraTelefone(e.target.value))}
                    onKeyDown={(e) => { if (e.key === "Enter") salvar(); }} placeholder="(00) 00000-0000" aria-label="Novo número"
                    className="min-w-0 flex-1 bg-transparent text-[15px] tabular-nums text-[var(--v2-tinta)] outline-none placeholder:text-[var(--v2-fraco)]" />
                </label>
                <button type="button" aria-pressed={whats} onClick={() => setWhats((v) => !v)}
                  className={`inline-flex h-11 items-center gap-2 rounded-[10px] border px-3.5 font-medium ${whats ? "border-[var(--v2-verde)] bg-[var(--v2-verde-suave)] text-[var(--v2-verde)]" : "border-[var(--v2-linha)] text-[var(--v2-mudo)] hover:text-[var(--v2-tinta)]"}`}>
                  {whats ? "✓ " : ""}Tem WhatsApp
                </button>
                <button type="button" disabled={salvando} onClick={salvar} className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-[var(--v2-pri)] px-4 font-semibold text-[var(--v2-pri-txt)] disabled:opacity-50">
                  {salvando ? "Salvando…" : "Salvar correção"}
                </button>
              </div>
              <div className="mt-3">
                <button type="button" disabled={salvando} onClick={naoEncontrado} className="text-[12.5px] font-medium text-[var(--v2-mudo)] hover:text-[var(--v2-vermelho)] disabled:opacity-50">
                  Número não encontrado (sai da fila e não conta na meta)
                </button>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
