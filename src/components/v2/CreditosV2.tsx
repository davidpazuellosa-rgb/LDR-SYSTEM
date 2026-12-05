"use client";

// Revisão de créditos (V2, admin), como na maquete: casos por pessoa e sinal, com risco e situação.
// Manter, reatribuir ou remover; tudo pode ser desfeito e fica na auditoria.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { apiPath } from "@/lib/path";
import { useToast } from "@/components/Toast";
import TabelaPadrao, { type ColunaV2 } from "@/components/v2/TabelaPadrao";
import Avatar from "@/components/v2/Avatar";
import type { Caso, Sinal, Situacao } from "@/lib/v2-creditos";

type Pessoa = { id: string; nome: string };
const SINAL: Record<Sinal, [string, ReactNode]> = {
  ritmo: ["Ritmo fora do normal", <path key="z" d="M13 3 4 14h7l-1 7 9-11h-7z" />],
  hifens: ["Hífens em massa", <path key="h" d="M5 12h14" />],
  grafia: ["Escrita suspeita", <><path key="a" d="M4 20h4L19 9l-4-4L4 16z" /><path key="b" d="m13 7 4 4" /></>],
};
const RISCO = { 3: ["Alto", "bg-[var(--v2-vermelho-suave)] text-[var(--v2-vermelho)]"], 2: ["Médio", "bg-[var(--v2-ambar-suave)] text-[var(--v2-ambar)]"], 1: ["Baixo", "bg-[var(--v2-hover)] text-[var(--v2-mudo)]"] } as const;
const SIT: Record<Situacao, [string, string]> = { pend: ["Pendente", "bg-[var(--v2-ambar-suave)] text-[var(--v2-ambar)]"], mantido: ["Mantido", "bg-[var(--v2-verde-suave)] text-[var(--v2-verde)]"], removido: ["Removido", "bg-[var(--v2-vermelho-suave)] text-[var(--v2-vermelho)]"], reatribuido: ["Reatribuído", "bg-[var(--v2-pri-suave)] text-[var(--v2-tinta)]"] };
const pill = "whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold";
const dia = (d: string) => { const hoje = new Date(); const k = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; const ontem = new Date(hoje.getTime() - 864e5); return d === k(hoje) ? "hoje" : d === k(ontem) ? "ontem" : d.split("-").reverse().slice(0, 2).join("/"); };
const ib = "grid h-8 w-8 place-items-center rounded-lg text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)] hover:text-[var(--v2-tinta)]";

export default function CreditosV2({ pessoas }: { pessoas: Pessoa[] }) {
  const toast = useToast();
  const [casos, setCasos] = useState<Caso[] | null>(null);
  const [reat, setReat] = useState<Caso | null>(null);
  const carregar = useCallback(async () => {
    const r = await fetch(apiPath("/api/v2/creditos")).catch(() => null);
    if (!r?.ok) { toast.error("Não foi possível carregar os casos."); setCasos([]); return; }
    setCasos((await r.json()).casos);
  }, [toast]);
  useEffect(() => { carregar(); }, [carregar]);

  async function agir(c: Caso, acao: "manter" | "remover" | "reatribuir" | "desfazer", paraId?: string) {
    if (acao === "remover" && !confirm(`Remover o crédito de ${c.linhas} ${c.linhas === 1 ? "linha" : "linhas"} de ${c.pessoa}? Dá para desfazer depois.`)) return;
    const r = await fetch(apiPath("/api/v2/creditos"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id, acao, paraId }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (!r?.ok) { toast.error("Não foi possível salvar a decisão.", d?.error || ""); return; }
    toast.success(acao === "manter" ? "Crédito mantido." : acao === "remover" ? `${d.linhas} ${d.linhas === 1 ? "crédito removido" : "créditos removidos"}.` : acao === "reatribuir" ? `${d.linhas} ${d.linhas === 1 ? "crédito reatribuído" : "créditos reatribuídos"}.` : "Decisão desfeita.");
    setReat(null);
    carregar();
  }

  if (!casos) return <p className="py-16 text-center text-[var(--v2-fraco)]">Carregando casos…</p>;
  const pend = casos.filter((c) => c.situacao === "pend"), alto = pend.filter((c) => c.risco === 3).length;
  const colunas: ColunaV2<Caso>[] = [
    { chave: "p", titulo: "Pessoa", celula: (c) => <span className="flex items-center gap-2.5"><Avatar a={{ userId: c.pessoaId, nome: c.pessoa }} tamanho={28} /><b className="font-semibold text-[var(--v2-tinta)]">{c.pessoa}</b></span> },
    { chave: "s", titulo: "Sinal", celula: (c) => <div><b className="flex items-center gap-1.5 font-semibold text-[var(--v2-tinta)]"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{SINAL[c.sinal][1]}</svg>{SINAL[c.sinal][0]}</b><small className="text-[var(--v2-fraco)]">{c.detalhe}</small></div> },
    { chave: "l", titulo: "Linhas", celula: (c) => <b className="tabular-nums text-[var(--v2-tinta)]">{c.linhas}</b> },
    { chave: "q", titulo: "Quando", celula: (c) => <span className="text-[var(--v2-mudo)]">{dia(c.dia)}</span> },
    { chave: "r", titulo: "Risco", celula: (c) => <span className={`${pill} ${RISCO[c.risco][1]}`}>{RISCO[c.risco][0]}</span> },
    { chave: "si", titulo: "Situação", celula: (c) => <span className={`${pill} ${SIT[c.situacao][1]}`}>{SIT[c.situacao][0]}</span> },
    { chave: "a", titulo: "", direita: true, celula: (c) => c.situacao === "pend" ? (
      <span className="inline-flex gap-0.5">
        <button type="button" className={ib} onClick={() => agir(c, "manter")} title="Manter o crédito" aria-label={`Manter crédito de ${c.pessoa}`}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg></button>
        <button type="button" className={ib} onClick={() => setReat(c)} title="Reatribuir a outra pessoa" aria-label={`Reatribuir crédito de ${c.pessoa}`}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M7 7h11l-3-3M17 17H6l3 3" /></svg></button>
        <button type="button" className={`${ib} hover:!text-[var(--v2-vermelho)]`} onClick={() => agir(c, "remover")} title="Remover crédito" aria-label={`Remover crédito de ${c.pessoa}`}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m9 9 6 6M15 9l-6 6" /></svg></button>
      </span>
    ) : <button type="button" onClick={() => agir(c, "desfazer")} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--v2-linha)] px-3 text-[12.5px] font-medium text-[var(--v2-texto)] hover:border-[var(--v2-fraco)]">Desfazer</button> },
  ];
  return (
    <div className="mx-auto max-w-[1280px]">
      <TabelaPadrao
        linhas={casos}
        colunas={colunas}
        chaveDa={(c) => c.id}
        buscaEm={(c) => `${c.pessoa} ${SINAL[c.sinal][0]} ${c.detalhe}`}
        placeholder="Buscar pessoa ou sinal…"
        filtros={[
          { chave: "sit", titulo: "Situação", opcoes: [["pend", "Pendentes"], ["mantido", "Mantidos"], ["removido", "Removidos"], ["reatribuido", "Reatribuídos"]], valor: (c) => c.situacao },
          { chave: "risco", titulo: "Risco", opcoes: [["3", "Alto"], ["2", "Médio"], ["1", "Baixo"]], valor: (c) => String(c.risco) },
          { chave: "sinal", titulo: "Sinal", opcoes: [["ritmo", "Ritmo fora do normal"], ["hifens", "Hífens em massa"], ["grafia", "Escrita suspeita"]], valor: (c) => c.sinal },
        ]}
        ordens={[{ chave: "risco", titulo: "Risco", valor: (c) => `${c.situacao === "pend" ? 0 : 1}${9 - c.risco}${c.dia}` }, { chave: "linhas", titulo: "Linhas", valor: (c) => -c.linhas }, { chave: "quando", titulo: "Quando", valor: (c) => c.dia }, { chave: "pessoa", titulo: "Pessoa (A–Z)", valor: (c) => c.pessoa.toLowerCase() }]}
        acoes={<><span className={`${pill} ${pend.length ? "bg-[var(--v2-ambar-suave)] text-[var(--v2-ambar)]" : "bg-[var(--v2-verde-suave)] text-[var(--v2-verde)]"}`}>{pend.length} pendentes</span>{alto > 0 && <span className={`${pill} bg-[var(--v2-vermelho-suave)] text-[var(--v2-vermelho)]`}>{alto} de risco alto</span>}</>}
        vazio="Nenhum caso nos últimos 7 dias."
        destaque={(c) => (c.situacao === "pend" && c.risco === 3 ? "alerta" : null)}
      />
      <p className="mt-2.5 flex items-center gap-1.5 text-xs text-[var(--v2-fraco)]"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6z" /></svg>Toda decisão fica na auditoria. Crédito removido pode ser devolvido ao dono original com Desfazer.</p>
      {reat && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-[rgba(13,33,73,.35)] p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setReat(null); }}>
          <form role="dialog" aria-modal="true" aria-label="Reatribuir crédito" onSubmit={(e) => { e.preventDefault(); const v = (e.currentTarget.elements.namedItem("para") as HTMLSelectElement).value; if (v) agir(reat, "reatribuir", v); }} className="w-[min(420px,100%)] rounded-[16px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-5 shadow-2xl">
            <h2 className="text-[17px] font-semibold text-[var(--v2-tinta)]">Reatribuir crédito</h2>
            <p className="mb-3.5 mt-1 text-[13px] text-[var(--v2-mudo)]">{reat.linhas} {reat.linhas === 1 ? "linha" : "linhas"} de {reat.pessoa} passam para:</p>
            <select name="para" required defaultValue="" className="h-[38px] w-full rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3 text-[13.5px] text-[var(--v2-texto)]"><option value="" disabled>Escolha a pessoa</option>{pessoas.filter((p) => p.id !== reat.pessoaId).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
            <div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => setReat(null)} className="h-[38px] rounded-[10px] border border-[var(--v2-linha)] px-3.5 font-medium text-[var(--v2-mudo)]">Cancelar</button><button type="submit" className="h-[38px] rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)]">Reatribuir</button></div>
          </form>
        </div>
      )}
    </div>
  );
}
