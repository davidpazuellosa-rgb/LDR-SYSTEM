"use client";

// Gestão › Metas (V2), como na maquete: abas "Metas individuais" (tabela + Nova meta) e
// "Atualização por área" (fila de áreas). O formulário mostra um resumo em frase do que vai valer.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { apiPath } from "@/lib/path";
import { useToast } from "@/components/Toast";
import TabelaPadrao, { type ColunaV2 } from "@/components/v2/TabelaPadrao";
import Avatar from "@/components/v2/Avatar";
import type { MetaComProgresso, Conta, Periodo, Para } from "@/lib/v2-metas";

type Pessoa = { id: string; nome: string };
type Planilha = { id: string; nome: string; ufs: string[] };
const CONTA: Record<Conta, string> = { linhas: "Linhas preenchidas", correcoes: "Correções resolvidas", validacoes: "Validações", creditos: "Créditos aprovados" };
const UN: Record<Conta, string> = { linhas: "linhas", correcoes: "correções", validacoes: "validações", creditos: "créditos" };
const PER: Record<Exclude<Periodo, "data">, string> = { dia: "por dia", semana: "por semana", mes: "por mês" };
const dm = (iso: string | null) => (iso ? iso.split("-").reverse().slice(0, 2).join("/") : "");
const nf = (n: number) => n.toLocaleString("pt-BR");
const qtdTexto = (m: { qtd: number; periodo: Periodo; ate: string | null }) => (m.periodo === "data" ? `${nf(m.qtd)} até ${dm(m.ate)}` : `${nf(m.qtd)} ${PER[m.periodo]}`);

const IC: Record<string, ReactNode> = {
  db: <><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" /></>,
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />,
  check: <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  team: <><circle cx="9" cy="8" r="3" /><path d="M3 20a6 6 0 0 1 12 0M16 4a3 3 0 0 1 0 6M21 20a6 6 0 0 0-4-5.6" /></>,
  marc: <><path d="M4 12l4 4 8-8" /><path d="M14 16l2 2 4-6" /></>,
  target: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><circle cx="12" cy="12" r=".6" /></>,
  edit: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13 7 4 4" /></>,
  cal: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4M16 3v4M4 10h16" /></>,
};
const I = ({ n, t = 16 }: { n: string; t?: number }) => <svg width={t} height={t} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{IC[n]}</svg>;

export default function MetasV2({ areas, pessoas, planilhas, campanhas }: { areas: ReactNode; pessoas: Pessoa[]; planilhas: Planilha[]; campanhas: string[] }) {
  const toast = useToast();
  const [aba, setAba] = useState<"indiv" | "area">("indiv");
  const [metas, setMetas] = useState<MetaComProgresso[] | null>(null);
  const [form, setForm] = useState<MetaComProgresso | "nova" | null>(null);
  const carregar = useCallback(async () => {
    const r = await fetch(apiPath("/api/v2/metas")).catch(() => null);
    if (!r?.ok) { toast.error("Não foi possível carregar as metas."); setMetas([]); return; }
    setMetas((await r.json()).metas);
  }, [toast]);
  useEffect(() => { carregar(); }, [carregar]);

  const colunas: ColunaV2<MetaComProgresso>[] = [
    { chave: "m", titulo: "Meta", celula: (m) => <div><b className="block font-semibold text-[var(--v2-tinta)]">{m.nome}</b><small className="text-[var(--v2-fraco)]">{m.onde}</small></div> },
    { chave: "c", titulo: "O que conta", celula: (m) => CONTA[m.conta] },
    { chave: "q", titulo: "Quantidade e período", celula: (m) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap">{qtdTexto(m)}{m.periodo === "data" && <span title="Aparece em Prazos" className="inline-flex items-center gap-1 rounded-full bg-[var(--v2-pri-suave)] px-2 py-0.5 text-[11px] font-semibold text-[var(--v2-tinta)]"><I n="cal" t={12} />Prazo</span>}</span> },
    { chave: "p", titulo: "Para quem", celula: (m) => m.para === "todos" ? <span className="inline-flex items-center gap-1.5 text-[var(--v2-mudo)]" title="A meta vale para cada pessoa da equipe"><I n="user" t={15} />Cada pessoa</span> : m.para === "grupo" ? <span className="inline-flex items-center gap-1.5 text-[var(--v2-mudo)]" title="Uma meta só, somando a equipe toda"><I n="team" t={15} />Equipe, somando</span> : (
      <span className="flex">{m.membros.slice(0, 4).map((p, i) => <span key={p.id} title={p.nome} className={i ? "-ml-1.5" : ""}><Avatar a={{ userId: p.id, nome: p.nome }} tamanho={26} className="ring-2 ring-[var(--v2-sup)]" /></span>)}{m.membros.length > 4 && <span className="-ml-1.5 grid h-[26px] w-[26px] place-items-center rounded-full bg-[var(--v2-hover)] text-[10px] font-bold text-[var(--v2-mudo)] ring-2 ring-[var(--v2-sup)]">+{m.membros.length - 4}</span>}</span>
    ) },
    { chave: "g", titulo: "Progresso", celula: (m) => { const pc = m.alvo ? (m.feito / m.alvo) * 100 : 0; return (
      <div className="flex min-w-[170px] items-center gap-2.5"><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--v2-hover)]"><i className={`block h-full rounded-full ${pc >= 100 ? "bg-[var(--v2-verde)]" : "bg-[var(--v2-pri)]"}`} style={{ width: `${Math.min(100, pc)}%` }} /></span><span className="whitespace-nowrap text-xs tabular-nums text-[var(--v2-mudo)]" title={m.para === "grupo" ? "Total da equipe" : "Média por pessoa"}>{m.para === "grupo" || m.membros.length <= 1 ? `${nf(m.feito)} de ${nf(m.qtd)}` : `${String(m.media).replace(".", ",")} de ${nf(m.qtd)} por pessoa`}</span></div>
    ); } },
    { chave: "a", titulo: "", direita: true, celula: (m) => <button type="button" onClick={() => setForm(m)} title="Editar meta" aria-label={`Editar meta: ${m.nome}`} className="grid h-8 w-8 place-items-center rounded-lg text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)] hover:text-[var(--v2-tinta)]"><I n="edit" /></button> },
  ];

  return (
    <div className="mx-auto max-w-[1280px]">
      <div role="tablist" aria-label="Metas" className="mb-4 inline-flex rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-[3px]">
        {([["indiv", "Metas individuais", "user"], ["area", "Atualização por área", "db"]] as const).map(([k, t, ic]) => <button key={k} type="button" role="tab" aria-selected={aba === k} onClick={() => setAba(k)} className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 font-medium ${aba === k ? "bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "text-[var(--v2-mudo)] hover:text-[var(--v2-tinta)]"}`}><I n={ic} t={15} />{t}</button>)}
      </div>
      {aba === "area" ? areas : metas === null ? <p className="py-16 text-center text-[var(--v2-fraco)]">Carregando metas…</p> : (
        <TabelaPadrao
          linhas={metas}
          colunas={colunas}
          chaveDa={(m) => m.id}
          buscaEm={(m) => `${m.nome} ${m.onde} ${CONTA[m.conta]} ${m.membros.map((x) => x.nome).join(" ")}`}
          placeholder="Buscar meta, planilha ou tipo…"
          filtros={[
            { chave: "conta", titulo: "O que conta", opcoes: [["linhas", "Linhas preenchidas"], ["correcoes", "Correções resolvidas"], ["validacoes", "Validações"]], valor: (m) => m.conta },
            { chave: "per", titulo: "Período", opcoes: [["dia", "Por dia"], ["semana", "Por semana"], ["mes", "Por mês"], ["data", "Até uma data"]], valor: (m) => m.periodo },
          ]}
          ordens={[
            { chave: "nome", titulo: "Nome (A–Z)", valor: (m) => m.nome.toLowerCase() },
            { chave: "qtd", titulo: "Quantidade", valor: (m) => m.qtd },
            { chave: "prog", titulo: "Progresso", valor: (m) => (m.alvo ? m.feito / m.alvo : 0) },
            { chave: "conta", titulo: "O que conta", valor: (m) => m.conta },
          ]}
          acoes={<button type="button" onClick={() => setForm("nova")} className="inline-flex h-[38px] items-center gap-2 rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)]">+ Nova meta</button>}
          vazio="Nenhuma meta encontrada."
        />
      )}
      {form && <FormMeta meta={form === "nova" ? null : form} pessoas={pessoas} planilhas={planilhas} campanhas={campanhas} onFechar={() => setForm(null)} onSalvo={(t) => { setForm(null); carregar(); toast.success(t); }} />}
    </div>
  );
}

function FormMeta({ meta, pessoas, planilhas, campanhas, onFechar, onSalvo }: { meta: MetaComProgresso | null; pessoas: Pessoa[]; planilhas: Planilha[]; campanhas: string[]; onFechar: () => void; onSalvo: (t: string) => void }) {
  const toast = useToast();
  const hoje = new Date(); const isoHoje = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;
  const [f, setF] = useState({
    nome: meta?.legado ? "" : meta?.nome || "", conta: (meta?.conta || "linhas") as Conta, qtd: meta?.qtd || 30, periodo: (meta?.periodo || "dia") as Periodo, ate: meta?.ate || "",
    para: (meta?.para || "todos") as Para, pessoas: meta?.pessoas || [], baseId: meta?.baseId || "", estado: meta?.estado || "", campanha: meta?.campanha || "",
  });
  const [salvando, setSalvando] = useState(false);
  const base = planilhas.find((p) => p.id === f.baseId);
  const quem = f.para === "todos" ? "Cada pessoa da equipe" : f.para === "grupo" ? "A equipe toda, somando" : f.pessoas.length ? pessoas.filter((p) => f.pessoas.includes(p.id)).map((p) => p.nome.split(" ")[0]).join(", ") : "Ninguém marcado ainda";
  const quando = f.periodo === "data" ? (f.ate ? `até ${dm(f.ate)}` : "até a data escolhida") : PER[f.periodo];
  const onde = f.conta === "correcoes" ? (f.campanha ? ` na campanha ${f.campanha}` : " em qualquer campanha") : base ? ` em ${base.nome}${f.estado ? ` · ${f.estado}` : ""}` : f.estado ? ` em qualquer planilha · ${f.estado}` : " em qualquer planilha";
  const card = (on: boolean) => `flex flex-col items-start gap-1.5 rounded-[12px] border p-3 text-left ${on ? "border-[var(--v2-pri)] bg-[var(--v2-pri-suave)] shadow-[inset_0_0_0_1px_var(--v2-pri)]" : "border-[var(--v2-linha)] hover:border-[var(--v2-fraco)]"}`;
  const rot = "mb-2 block text-[12px] font-semibold text-[var(--v2-tinta)]";
  const campo = "h-[38px] w-full rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3 text-[13.5px] text-[var(--v2-texto)] outline-none focus:border-[var(--v2-pri)]";

  async function salvar() {
    if (!f.nome.trim()) { toast.error("Dê um nome à meta.", "Ex.: Meta diária LDR"); return; }
    setSalvando(true);
    const r = await fetch(apiPath("/api/v2/metas"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, id: meta?.id, baseId: f.baseId || null, estado: f.estado || null, campanha: f.campanha || null, ate: f.periodo === "data" ? f.ate : null }) }).catch(() => null);
    setSalvando(false);
    if (!r?.ok) { toast.error("Não foi possível salvar a meta.", (await r?.json().catch(() => ({})))?.error || ""); return; }
    onSalvo(meta ? "Meta salva." : f.periodo === "data" ? `Meta criada. Também aparece em Prazos até ${dm(f.ate)}.` : "Meta criada. Já aparece para quem ela vale.");
  }
  async function apagar() {
    if (!meta || !confirm(`Apagar a meta “${meta.nome}”? Quem tem essa meta recebe um aviso.`)) return;
    const r = await fetch(apiPath(`/api/v2/metas?id=${encodeURIComponent(meta.id)}`), { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast.error("Não foi possível apagar a meta."); return; }
    onSalvo("Meta apagada.");
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[rgba(13,33,73,.35)] p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div role="dialog" aria-modal="true" aria-label={meta ? "Editar meta" : "Nova meta"} className="my-6 w-[min(620px,100%)] rounded-[18px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-6 shadow-2xl">
        <div className="mb-5 flex items-start gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-[12px] bg-[var(--v2-pri-suave)] text-[var(--v2-tinta)]"><I n="target" t={20} /></span>
          <div className="flex-1"><h2 className="text-[18px] font-semibold text-[var(--v2-tinta)]">{meta ? "Editar meta" : "Nova meta"}</h2>{meta && <p className="text-[12.5px] text-[var(--v2-mudo)]">As mudanças valem a partir de hoje e ficam na auditoria.</p>}</div>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="grid h-8 w-8 place-items-center rounded-lg text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)]">×</button>
        </div>

        <label className="mb-5 block"><span className={rot}>Nome da meta</span><input autoFocus value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Ex.: Meta diária LDR" className={campo} /></label>

        <div className="mb-5"><span className={rot}>O que conta</span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {([["linhas", "db"], ["correcoes", "phone"], ["validacoes", "check"], ["creditos", "check"]] as const).map(([c, ic]) => (
              <button key={c} type="button" disabled={c === "creditos"} aria-pressed={f.conta === c} onClick={() => setF({ ...f, conta: c })} className={`${card(f.conta === c)} disabled:cursor-not-allowed disabled:opacity-45`} title={c === "creditos" ? "Chega quando a revisão de créditos registrar o aceite" : undefined}>
                <span className="grid h-8 w-8 place-items-center rounded-[9px] bg-[var(--v2-hover)] text-[var(--v2-tinta)]"><I n={ic} t={17} /></span><b className="text-[12.5px] font-semibold text-[var(--v2-tinta)]">{CONTA[c]}</b>{c === "creditos" && <small className="text-[11px] text-[var(--v2-fraco)]">em breve</small>}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-5"><span className={rot}>Quanto e quando</span>
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex h-[38px] items-center overflow-hidden rounded-[10px] border border-[var(--v2-linha)]">
              <button type="button" aria-label="Diminuir" onClick={() => setF({ ...f, qtd: Math.max(1, f.qtd - (f.periodo === "data" ? 50 : 5)) })} className="h-full w-9 text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)]">−</button>
              <input type="number" min={1} value={f.qtd} onChange={(e) => setF({ ...f, qtd: Math.max(0, Number(e.target.value) || 0) })} aria-label="Quantidade" className="h-full w-20 border-x border-[var(--v2-linha)] bg-transparent text-center tabular-nums text-[var(--v2-tinta)] outline-none" />
              <button type="button" aria-label="Aumentar" onClick={() => setF({ ...f, qtd: f.qtd + (f.periodo === "data" ? 50 : 5) })} className="h-full w-9 text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)]">+</button>
              <span className="px-3 text-[12.5px] text-[var(--v2-mudo)]">{UN[f.conta]}</span>
            </div>
            <div className="inline-flex rounded-[10px] border border-[var(--v2-linha)] p-[3px]">
              {([["dia", "Dia"], ["semana", "Semana"], ["mes", "Mês"], ["data", "Até uma data"]] as const).map(([p, t]) => <button key={p} type="button" aria-pressed={f.periodo === p} onClick={() => setF({ ...f, periodo: p })} className={`h-8 rounded-lg px-3 font-medium ${f.periodo === p ? "bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "text-[var(--v2-mudo)] hover:text-[var(--v2-tinta)]"}`}>{t}</button>)}
            </div>
          </div>
          {f.periodo === "data" && <div className="mt-3 flex flex-wrap items-center gap-2.5 text-[12.5px] text-[var(--v2-mudo)]"><I n="cal" />Termina em<input type="date" min={isoHoje} value={f.ate} onChange={(e) => setF({ ...f, ate: e.target.value })} className={`${campo} w-auto`} /><small className="text-[var(--v2-fraco)]">Aparece também em Prazos.</small></div>}
        </div>

        <div className="mb-5"><span className={rot}>Para quem</span>
          <div className="grid grid-cols-3 gap-2">
            {([["todos", "user", "Cada pessoa"], ["grupo", "team", "Equipe, somando"], ["marcadas", "marc", "Pessoas marcadas"]] as const).map(([p, ic, t]) => (
              <button key={p} type="button" aria-pressed={f.para === p} onClick={() => setF({ ...f, para: p })} className={card(f.para === p)}><span className="grid h-8 w-8 place-items-center rounded-[9px] bg-[var(--v2-hover)] text-[var(--v2-tinta)]"><I n={ic} t={17} /></span><b className="text-[12.5px] font-semibold text-[var(--v2-tinta)]">{t}</b></button>
            ))}
          </div>
          {f.para === "marcadas" && (
            <div className="mt-3 grid max-h-[180px] gap-1 overflow-y-auto rounded-[12px] border border-[var(--v2-linha)] p-2 sm:grid-cols-2">
              {pessoas.map((p) => <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-[var(--v2-hover)]"><input type="checkbox" checked={f.pessoas.includes(p.id)} onChange={(e) => setF({ ...f, pessoas: e.target.checked ? [...f.pessoas, p.id] : f.pessoas.filter((x) => x !== p.id) })} /><Avatar a={{ userId: p.id, nome: p.nome }} tamanho={22} /><span className="truncate text-[13px] text-[var(--v2-texto)]">{p.nome}</span></label>)}
            </div>
          )}
        </div>

        <div className="mb-5"><span className={rot}>Onde vale</span>
          {f.conta === "correcoes" ? (
            <select value={f.campanha} onChange={(e) => setF({ ...f, campanha: e.target.value })} className={campo} aria-label="Campanha"><option value="">Qualquer campanha</option>{campanhas.map((c) => <option key={c} value={c}>{c}</option>)}</select>
          ) : (
            <div className="grid gap-2 sm:grid-cols-[1fr_140px]">
              <select value={f.baseId} onChange={(e) => setF({ ...f, baseId: e.target.value, estado: "" })} className={campo} aria-label="Planilha"><option value="">Todas as planilhas</option>{planilhas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
              <select value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value })} className={campo} aria-label="Estado"><option value="">Todos os estados</option>{(base ? base.ufs : [...new Set(planilhas.flatMap((p) => p.ufs))].sort()).map((u) => <option key={u} value={u}>{u}</option>)}</select>
            </div>
          )}
        </div>

        <div className="mb-5 flex items-start gap-2.5 rounded-[12px] bg-[var(--v2-pri-suave)] px-4 py-3 text-[13px] text-[var(--v2-tinta)]" aria-live="polite"><I n="target" /><span><b>{quem}</b> {f.para === "grupo" ? "chega a" : "faz"} <b>{nf(f.qtd)} {UN[f.conta]}</b> {quando}{onde}.</span></div>

        <div className="flex items-center gap-2">
          {meta && <button type="button" onClick={apagar} className="h-[38px] rounded-[10px] px-3 font-medium text-[var(--v2-vermelho)] hover:bg-[var(--v2-vermelho-suave)]">Apagar meta</button>}
          <span className="flex-1" />
          <button type="button" onClick={onFechar} className="h-[38px] rounded-[10px] border border-[var(--v2-linha)] px-3.5 font-medium text-[var(--v2-mudo)]">Cancelar</button>
          <button type="button" onClick={salvar} disabled={salvando} className="inline-flex h-[38px] items-center gap-2 rounded-[10px] bg-[var(--v2-pri)] px-4 font-semibold text-[var(--v2-pri-txt)] disabled:opacity-50"><I n="check" />{meta ? "Salvar meta" : "Criar meta"}</button>
        </div>
      </div>
    </div>
  );
}
