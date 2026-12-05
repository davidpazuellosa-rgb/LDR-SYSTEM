"use client";

// Saúde dos dados (V2, admin), como na maquete: anel com % de linhas saudáveis, tabela de problemas
// (busca, filtros, ordem), Ver na planilha e, onde é seguro, Resolver em massa com prévia e Desfazer.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiPath } from "@/lib/path";
import { useToast } from "@/components/Toast";
import TabelaPadrao, { type ColunaV2 } from "@/components/v2/TabelaPadrao";
import type { Problema, TipoProblema } from "@/lib/v2-saude";

type Linha = Problema & { resolvido: number };
type Dados = { problemas: Problema[]; total: number; saudaveis: number; corrigidas: { tipo: TipoProblema; baseId: string; n: number }[] };
const G = { 3: ["Alta", "bg-[var(--v2-vermelho-suave)] text-[var(--v2-vermelho)]"], 2: ["Média", "bg-[var(--v2-ambar-suave)] text-[var(--v2-ambar)]"], 1: ["Baixa", "bg-[var(--v2-hover)] text-[var(--v2-mudo)]"] } as const;
const pill = "whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold";
const nf = (n: number) => n.toLocaleString("pt-BR");
const NOME_CAMPO: Record<string, string> = { cidade: "Cidade", telefonePrefeitura: "Telefone", emailInstitucional: "E-mail", nomePrefeito: "Prefeito(a)", whatsapp: "WhatsApp", siteOficial: "Site", secretariaAdmin: "Secretaria" };

export default function SaudeV2() {
  const toast = useToast();
  const [d, setD] = useState<Dados | null>(null);
  const [prev, setPrev] = useState<{ p: Linha; itens: { contactId: string; campo: string; de: string; para: string }[] } | null>(null);
  const carregar = useCallback(async () => {
    const r = await fetch(apiPath("/api/v2/saude")).catch(() => null);
    if (!r?.ok) { toast.error("Não foi possível carregar a saúde dos dados."); return; }
    setD(await r.json());
  }, [toast]);
  useEffect(() => { carregar(); }, [carregar]);

  async function abrirPrevia(p: Linha) {
    const r = await fetch(apiPath(`/api/v2/saude?previa=${p.tipo}&baseId=${encodeURIComponent(p.baseId)}`)).catch(() => null);
    if (!r?.ok) { toast.error("Não foi possível montar a prévia."); return; }
    setPrev({ p, itens: (await r.json()).itens });
  }
  async function enviar(p: Linha, acao: "resolver" | "desfazer") {
    const r = await fetch(apiPath("/api/v2/saude"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipo: p.tipo, baseId: p.baseId, acao }) }).catch(() => null);
    const x = await r?.json().catch(() => ({}));
    if (!r?.ok) { toast.error("Não foi possível concluir.", x?.error || ""); return; }
    toast.success(acao === "resolver" ? `${x.n} ${x.n === 1 ? "célula corrigida" : "células corrigidas"}.` : `${x.n} ${x.n === 1 ? "célula voltou" : "células voltaram"} ao que era.`);
    setPrev(null);
    carregar();
  }

  if (!d) return <p className="py-16 text-center text-[var(--v2-fraco)]">Analisando as planilhas…</p>;
  // Corrigidos em massa nos últimos 7 dias aparecem como "Resolvido" (com Desfazer), mesmo sem itens.
  const linhas: Linha[] = [
    ...d.problemas.map((p) => ({ ...p, resolvido: 0 })),
    ...d.corrigidas.filter((c) => !d.problemas.some((p) => p.tipo === c.tipo && p.baseId === c.baseId)).map((c) => ({ id: `${c.tipo}|${c.baseId}`, tipo: c.tipo, titulo: c.tipo === "nome" ? "Nome fora do padrão" : "Espaços sobrando", baseId: c.baseId, planilha: "", n: 0, g: 1 as const, exemplo: `${c.n} células corrigidas em massa`, massa: true, resolvido: c.n })),
  ];
  const abertos = d.problemas.length, itens = d.problemas.reduce((s, p) => s + p.n, 0);
  const colunas: ColunaV2<Linha>[] = [
    { chave: "t", titulo: "Problema", celula: (p) => <div><b className="block font-semibold text-[var(--v2-tinta)]">{p.titulo}</b><small className="text-[var(--v2-fraco)]">{p.resolvido ? p.exemplo : `Ex.: ${p.exemplo}`}</small></div> },
    { chave: "pl", titulo: "Planilha", celula: (p) => <span className="text-[var(--v2-mudo)]">{p.planilha || "—"}</span> },
    { chave: "n", titulo: "Itens", celula: (p) => <b className="tabular-nums text-[var(--v2-tinta)]">{nf(p.n)}</b> },
    { chave: "g", titulo: "Gravidade", celula: (p) => <span className={`${pill} ${G[p.g][1]}`}>{G[p.g][0]}</span> },
    { chave: "s", titulo: "Situação", celula: (p) => p.resolvido ? <span className={`${pill} bg-[var(--v2-verde-suave)] text-[var(--v2-verde)]`}>Resolvido</span> : <span className={`${pill} bg-[var(--v2-hover)] text-[var(--v2-mudo)]`}>Em aberto</span> },
    { chave: "a", titulo: "", direita: true, celula: (p) => (
      <span className="inline-flex items-center gap-1.5">
        {!p.resolvido && <Link href={`/v2/bases/${p.baseId}`} title="Ver na planilha" aria-label="Ver na planilha" className="grid h-8 w-8 place-items-center rounded-lg text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)] hover:text-[var(--v2-tinta)]"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12" /><circle cx="12" cy="12" r="3" /></svg></Link>}
        {p.resolvido ? <button type="button" onClick={() => enviar(p, "desfazer")} className="inline-flex h-8 items-center rounded-lg border border-[var(--v2-linha)] px-3 text-[12.5px] font-medium text-[var(--v2-texto)]">Desfazer</button>
          : p.massa ? <button type="button" onClick={() => abrirPrevia(p)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--v2-linha)] px-3 text-[12.5px] font-medium text-[var(--v2-texto)] hover:border-[var(--v2-fraco)]"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M13 3 4 14h7l-1 7 9-11h-7z" /></svg>Resolver em massa</button>
          : null}
      </span>
    ) },
  ];
  return (
    <div className="mx-auto max-w-[1280px]">
      <section className="mb-4 flex items-center gap-4 rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-5 py-4">
        <svg viewBox="0 0 36 36" width="64" height="64" role="img" aria-label={`${d.saudaveis}% dos dados saudáveis`}><circle cx="18" cy="18" r="15.9" fill="none" stroke="var(--v2-hover)" strokeWidth="3.5" /><circle cx="18" cy="18" r="15.9" fill="none" stroke="var(--v2-verde)" strokeWidth="3.5" strokeDasharray={`${d.saudaveis} 100`} transform="rotate(-90 18 18)" strokeLinecap="round" /><text x="18" y="21" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--v2-tinta)">{d.saudaveis}%</text></svg>
        <div><b className="block text-[15px] font-semibold text-[var(--v2-tinta)]">{d.saudaveis}% dos dados saudáveis</b><small className="text-[var(--v2-mudo)]">{nf(d.total)} cidades monitoradas · {nf(itens)} itens com problema em {abertos} {abertos === 1 ? "grupo" : "grupos"}</small></div>
      </section>
      <TabelaPadrao
        linhas={linhas}
        colunas={colunas}
        chaveDa={(p) => p.id}
        buscaEm={(p) => `${p.titulo} ${p.planilha} ${p.exemplo}`}
        placeholder="Buscar problema ou planilha…"
        filtros={[
          { chave: "g", titulo: "Gravidade", opcoes: [["3", "Alta"], ["2", "Média"], ["1", "Baixa"]], valor: (p) => String(p.g) },
          { chave: "pl", titulo: "Planilha", opcoes: [...new Set(linhas.map((p) => p.planilha).filter(Boolean))].sort().map((x) => [x, x] as [string, string]), valor: (p) => p.planilha },
          { chave: "ok", titulo: "Situação", opcoes: [["aberto", "Em aberto"], ["ok", "Resolvidos"]], valor: (p) => (p.resolvido ? "ok" : "aberto") },
        ]}
        ordens={[{ chave: "g", titulo: "Gravidade", valor: (p) => -(p.g * 100000 + p.n) }, { chave: "n", titulo: "Itens", valor: (p) => -p.n }, { chave: "t", titulo: "Problema (A–Z)", valor: (p) => p.titulo.toLowerCase() }]}
        vazio="Nenhum problema encontrado."
        destaque={(p) => (!p.resolvido && p.g === 3 ? "alerta" : null)}
      />
      {prev && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-[rgba(13,33,73,.35)] p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setPrev(null); }}>
          <div role="dialog" aria-modal="true" aria-label="Resolver em massa" className="w-[min(520px,100%)] rounded-[16px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-5 shadow-2xl">
            <h2 className="text-[17px] font-semibold text-[var(--v2-tinta)]">Resolver em massa</h2>
            <p className="mb-3 mt-1 text-[13px] text-[var(--v2-mudo)]">{prev.p.titulo} · {prev.p.planilha}. Veja a prévia antes de aplicar; dá para desfazer depois.</p>
            <div className="max-h-[300px] overflow-y-auto rounded-[12px] bg-[var(--v2-hover)] p-3">
              <b className="text-[var(--v2-tinta)]">{prev.itens.length} {prev.itens.length === 1 ? "célula muda" : "células mudam"}</b>
              {prev.itens.slice(0, 8).map((i) => <div key={i.contactId + i.campo} className="flex items-center gap-2 py-1 text-[12.5px]"><span className="w-20 shrink-0 text-[var(--v2-fraco)]">{NOME_CAMPO[i.campo] || i.campo}</span><s className="truncate text-[var(--v2-fraco)]">{i.de}</s>→<b className="truncate">{i.para}</b></div>)}
              {prev.itens.length > 8 && <small className="text-[var(--v2-mudo)]">e mais {prev.itens.length - 8}</small>}
            </div>
            <div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => setPrev(null)} className="h-[38px] rounded-[10px] border border-[var(--v2-linha)] px-3.5 font-medium text-[var(--v2-mudo)]">Cancelar</button><button type="button" disabled={!prev.itens.length} onClick={() => enviar(prev.p, "resolver")} className="h-[38px] rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)] disabled:opacity-50">Aplicar</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
