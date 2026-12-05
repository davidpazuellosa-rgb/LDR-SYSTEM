"use client";

// Prazos (V2), como na maquete: tabela única com busca, Filtros (situação), Ordem, Meus/Equipe/Todos
// e, para o admin, Novo prazo. Prazos das metas vêm sozinhos; os criados pelo admin se marcam feitos.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { apiPath } from "@/lib/path";
import { useToast } from "@/components/Toast";
import TabelaPadrao, { type ColunaV2 } from "@/components/v2/TabelaPadrao";
import Avatar from "@/components/v2/Avatar";
import type { PrazoV2 } from "@/lib/v2-prazos";

type Pessoa = { id: string; nome: string };
type Planilha = { id: string; nome: string };
const HOJE = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const diasAte = (ate: string) => { const [a, m, d] = ate.split("-").map(Number); return Math.round((new Date(a, m - 1, d).getTime() - HOJE().getTime()) / 864e5); };
const dm = (ate: string) => ate.split("-").reverse().slice(0, 2).join("/");
const sit = (p: PrazoV2) => { if (p.ok) return "feito"; const n = diasAte(p.ate); return n < 0 ? "atr" : n === 0 ? "hoje" : n <= 6 ? "semana" : "depois"; };
const pct = (p: PrazoV2) => (p.progresso && p.progresso.alvo > 0 ? (p.progresso.feito / p.progresso.alvo) * 100 : -1);
const pill = "rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold whitespace-nowrap";
function Selo({ p }: { p: PrazoV2 }) {
  if (p.ok) return <span className={`${pill} bg-[var(--v2-verde-suave)] text-[var(--v2-verde)]`}>Concluído</span>;
  const n = diasAte(p.ate);
  if (n < 0) return <span className={`${pill} bg-[var(--v2-vermelho-suave)] text-[var(--v2-vermelho)]`}>{-n === 1 ? "1 dia atrasado" : `${-n} dias atrasado`}</span>;
  if (n === 0) return <span className={`${pill} bg-[var(--v2-ambar-suave)] text-[var(--v2-ambar)]`}>Vence hoje</span>;
  if (n === 1) return <span className={`${pill} bg-[var(--v2-pri-suave)] text-[var(--v2-tinta)]`}>Amanhã</span>;
  return <span className={`${pill} bg-[var(--v2-hover)] text-[var(--v2-mudo)]`}>Faltam {n} dias</span>;
}

export default function PrazosV2({ me, admin, pessoas, planilhas }: { me: Pessoa; admin: boolean; pessoas: Pessoa[]; planilhas: Planilha[] }) {
  const toast = useToast();
  const [prazos, setPrazos] = useState<PrazoV2[] | null>(null);
  const [de, setDe] = useState<"meus" | "equipe" | "todos">("meus");
  const [novo, setNovo] = useState(false);

  const carregar = useCallback(async () => {
    const r = await fetch(apiPath("/api/v2/prazos")).catch(() => null);
    if (!r?.ok) { toast.error("Não foi possível carregar os prazos."); setPrazos([]); return; }
    setPrazos((await r.json()).prazos);
  }, [toast]);
  useEffect(() => { carregar(); }, [carregar]);

  async function marcar(p: PrazoV2, feito: boolean) {
    setPrazos((l) => l?.map((x) => (x.id === p.id ? { ...x, ok: feito } : x)) ?? l);
    const r = await fetch(apiPath("/api/v2/prazos"), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: p.id, feito }) }).catch(() => null);
    if (!r?.ok) { toast.error("Não foi possível salvar.", (await r?.json().catch(() => ({})))?.error || ""); carregar(); }
  }

  const lista = useMemo(() => (prazos || []).filter((p) => (de === "meus" ? p.resp?.id === me.id : de === "equipe" ? !p.resp : true)), [prazos, de, me.id]);
  const colunas: ColunaV2<PrazoV2>[] = [
    { chave: "ck", titulo: "", celula: (p) => <input type="checkbox" checked={p.ok} disabled={!p.manual || (!admin && !!p.resp && p.resp.id !== me.id)} title={p.manual ? (p.ok ? "Reabrir" : "Concluir") : "Conclui sozinho quando a meta é batida"} aria-label={`Concluir: ${p.titulo}`} onChange={(e) => marcar(p, e.target.checked)} className="h-4 w-4 accent-[var(--v2-pri)]" /> },
    { chave: "t", titulo: "Prazo", celula: (p) => <div className={p.ok ? "opacity-60" : ""}><b className={`block font-semibold text-[var(--v2-tinta)] ${p.ok ? "line-through" : ""}`}>{p.titulo}</b><small className="text-[var(--v2-fraco)]">até {dm(p.ate)}</small></div> },
    { chave: "p", titulo: "Progresso", celula: (p) => p.progresso ? (
      <div className="flex min-w-[150px] items-center gap-2.5"><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--v2-hover)]"><i className={`block h-full rounded-full ${pct(p) >= 100 ? "bg-[var(--v2-verde)]" : "bg-[var(--v2-pri)]"}`} style={{ width: `${Math.min(100, pct(p))}%` }} /></span><span className="whitespace-nowrap text-xs tabular-nums text-[var(--v2-mudo)]">{p.progresso.feito.toLocaleString("pt-BR")} de {p.progresso.alvo.toLocaleString("pt-BR")}</span></div>
    ) : <span className="text-[var(--v2-fraco)]">—</span> },
    { chave: "r", titulo: "Responsável", celula: (p) => p.resp ? <span title={p.resp.id === me.id ? `${p.resp.nome} (você)` : p.resp.nome}><Avatar a={{ userId: p.resp.id, nome: p.resp.nome }} tamanho={28} /></span> : <span title="Equipe" className="grid h-7 w-7 place-items-center rounded-full bg-[var(--v2-pri-suave)] text-[var(--v2-tinta)]"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="9" cy="8" r="3" /><path d="M3 20a6 6 0 0 1 12 0M16 4a3 3 0 0 1 0 6M21 20a6 6 0 0 0-4-5.6" /></svg></span> },
    { chave: "s", titulo: "Situação", celula: (p) => <Selo p={p} /> },
    { chave: "a", titulo: "", direita: true, celula: (p) => (
      <span className="inline-flex items-center gap-1.5">
        {p.link && <Link href={p.link.url} className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--v2-linha)] px-3 text-[12.5px] font-medium text-[var(--v2-texto)] hover:border-[var(--v2-fraco)]">{p.link.rotulo}<span aria-hidden="true">›</span></Link>}
        {admin && p.manual && <button type="button" onClick={async () => { if (!confirm(`Apagar o prazo “${p.titulo}”?`)) return; const r = await fetch(apiPath(`/api/v2/prazos?id=${encodeURIComponent(p.id)}`), { method: "DELETE" }).catch(() => null); if (r?.ok) setPrazos((l) => l?.filter((x) => x.id !== p.id) ?? l); else toast.error("Não foi possível apagar."); }} title="Apagar prazo" aria-label={`Apagar ${p.titulo}`} className="grid h-8 w-8 place-items-center rounded-lg text-[var(--v2-fraco)] hover:bg-[var(--v2-hover)] hover:text-[var(--v2-vermelho)]">×</button>}
      </span>
    ) },
  ];

  const seg = (
    <div role="group" aria-label="De quem são os prazos" className="inline-flex rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-[3px]">
      {([["meus", "Meus"], ["equipe", "Equipe"], ["todos", "Todos"]] as const).map(([k, t]) => <button key={k} type="button" aria-pressed={de === k} onClick={() => setDe(k)} className={`h-8 rounded-lg px-3 font-medium ${de === k ? "bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "text-[var(--v2-mudo)] hover:text-[var(--v2-tinta)]"}`}>{t}</button>)}
    </div>
  );

  return (
    <div className="mx-auto max-w-[1280px]">
      {prazos === null ? <p className="py-16 text-center text-[var(--v2-fraco)]">Carregando prazos…</p> : (
        <TabelaPadrao
          linhas={lista}
          colunas={colunas}
          chaveDa={(p) => p.id}
          buscaEm={(p) => `${p.titulo} ${dm(p.ate)} ${p.resp?.nome || "Equipe"}`}
          placeholder="Buscar prazo, data ou responsável…"
          filtros={[{ chave: "sit", titulo: "Situação", opcoes: [["abertas", "Em aberto"], ["atr", "Atrasados"], ["hoje", "Vence hoje"], ["semana", "Esta semana"], ["depois", "Depois"], ["feito", "Concluídos"]], valor: (p) => sit(p) }]}
          ordens={[
            { chave: "venc", titulo: "Vencimento", valor: (p) => `${p.ok ? 1 : 0}${p.ate}` },
            { chave: "prog", titulo: "Progresso", valor: (p) => pct(p) },
            { chave: "titulo", titulo: "Prazo (A–Z)", valor: (p) => p.titulo.toLowerCase() },
            { chave: "resp", titulo: "Responsável", valor: (p) => p.resp?.nome || "Equipe" },
          ]}
          acoes={<>{seg}{admin && <button type="button" onClick={() => setNovo(true)} className="inline-flex h-[38px] items-center gap-2 rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)]">+ Novo prazo</button>}</>}
          vazio="Nenhum prazo encontrado."
          destaque={(p) => (!p.ok && diasAte(p.ate) < 0 ? "alerta" : null)}
        />
      )}
      {novo && <NovoPrazo pessoas={pessoas} planilhas={planilhas} onFechar={() => setNovo(false)} onCriado={() => { setNovo(false); carregar(); toast.success("Prazo criado."); }} />}
    </div>
  );
}

function NovoPrazo({ pessoas, planilhas, onFechar, onCriado }: { pessoas: Pessoa[]; planilhas: Planilha[]; onFechar: () => void; onCriado: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ titulo: "", ate: "", responsavelId: "", baseId: "" });
  const [salvando, setSalvando] = useState(false);
  const campo = "h-[38px] w-full rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3 text-[13.5px] text-[var(--v2-texto)] outline-none focus:border-[var(--v2-pri)]";
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    const r = await fetch(apiPath("/api/v2/prazos"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, responsavelId: f.responsavelId || null, baseId: f.baseId || null }) }).catch(() => null);
    setSalvando(false);
    if (!r?.ok) { toast.error("Não foi possível criar o prazo.", (await r?.json().catch(() => ({})))?.error || ""); return; }
    onCriado();
  }
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[rgba(13,33,73,.35)] p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <form role="dialog" aria-modal="true" aria-label="Novo prazo" onSubmit={salvar} className="w-[min(460px,100%)] rounded-[16px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-5 shadow-2xl">
        <h2 className="mb-3.5 text-[17px] font-semibold text-[var(--v2-tinta)]">Novo prazo</h2>
        <label className="mb-3 grid gap-1 text-xs font-medium text-[var(--v2-mudo)]">O que precisa ser feito<input autoFocus required value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder="Ex.: Fechar planilha Câmaras · Nordeste" className={campo} /></label>
        <div className="mb-3 grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-xs font-medium text-[var(--v2-mudo)]">Até<input type="date" required value={f.ate} onChange={(e) => setF({ ...f, ate: e.target.value })} className={campo} /></label>
          <label className="grid gap-1 text-xs font-medium text-[var(--v2-mudo)]">Responsável<select value={f.responsavelId} onChange={(e) => setF({ ...f, responsavelId: e.target.value })} className={campo}><option value="">Equipe</option>{pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
        </div>
        <label className="mb-1 grid gap-1 text-xs font-medium text-[var(--v2-mudo)]">Planilha (opcional: mostra o progresso)<select value={f.baseId} onChange={(e) => setF({ ...f, baseId: e.target.value })} className={campo}><option value="">Nenhuma</option>{planilhas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onFechar} className="h-[38px] rounded-[10px] border border-[var(--v2-linha)] px-3.5 font-medium text-[var(--v2-mudo)]">Cancelar</button>
          <button type="submit" disabled={salvando} className="h-[38px] rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)] disabled:opacity-50">Criar prazo</button>
        </div>
      </form>
    </div>
  );
}
