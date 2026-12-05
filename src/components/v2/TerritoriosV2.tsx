"use client";

// Territórios (V2, admin), como na maquete: tabela por pessoa (estados, cidades, preenchido) e o
// mapa para atribuir. Dar um estado a alguém cria a meta de preenchimento da pessoa naquele estado.
import { useCallback, useEffect, useState } from "react";
import { apiPath } from "@/lib/path";
import { useToast } from "@/components/Toast";
import TabelaPadrao, { type ColunaV2 } from "@/components/v2/TabelaPadrao";
import Avatar from "@/components/v2/Avatar";
import { UF_GRADE } from "@/lib/v2-ldr-calc";

type Pessoa = { id: string; nome: string; ufs: string[]; cidades: number; pct: number; removiveis: Record<string, string[]> };
type Planilha = { id: string; nome: string; ufs: string[] };
const CORES = ["#4f46e5", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#14b8a6", "#ef4444", "#64748b", "#84cc16"];
const nf = (n: number) => n.toLocaleString("pt-BR");

export default function TerritoriosV2({ planilhas }: { planilhas: Planilha[] }) {
  const toast = useToast();
  const [pessoas, setPessoas] = useState<Pessoa[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [dar, setDar] = useState<string | null>(null); // UF sendo atribuída
  const carregar = useCallback(async () => {
    const r = await fetch(apiPath("/api/v2/territorios")).catch(() => null);
    if (!r?.ok) { toast.error("Não foi possível carregar os territórios."); setPessoas([]); return; }
    const d = await r.json();
    setPessoas(d.pessoas);
    setSel((s) => s ?? d.pessoas[0]?.id ?? null);
  }, [toast]);
  useEffect(() => { carregar(); }, [carregar]);

  if (!pessoas) return <p className="py-16 text-center text-[var(--v2-fraco)]">Carregando territórios…</p>;
  const cor = (id: string) => CORES[Math.max(0, pessoas.findIndex((p) => p.id === id)) % CORES.length];
  const donos = (uf: string) => pessoas.filter((p) => p.ufs.includes(uf));
  const livres = Object.keys(UF_GRADE).filter((u) => donos(u).length === 0).sort();
  const atual = pessoas.find((p) => p.id === sel) || null;

  async function clicar(uf: string) {
    if (!atual) return;
    if (atual.ufs.includes(uf)) {
      if (!atual.removiveis[uf]) { toast.error(`${uf} vem de uma meta da planilha toda ou com mais pessoas.`, "Edite essa meta em Gestão › Metas."); return; }
      if (!confirm(`Tirar ${uf} de ${atual.nome}? As metas dela nesse estado são apagadas.`)) return;
      const r = await fetch(apiPath("/api/v2/territorios"), { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: atual.id, uf }) }).catch(() => null);
      if (!r?.ok) { toast.error("Não foi possível tirar o estado.", (await r?.json().catch(() => ({})))?.error || ""); return; }
      toast.success(`${uf} saiu do território de ${atual.nome.split(" ")[0]}.`);
      carregar();
      return;
    }
    if (!planilhas.some((p) => p.ufs.includes(uf))) { toast.error(`Nenhuma planilha tem linhas de ${uf} ainda.`); return; }
    setDar(uf);
  }

  const colunas: ColunaV2<Pessoa>[] = [
    { chave: "p", titulo: "Pessoa", celula: (p) => (
      <button type="button" onClick={() => setSel(p.id)} aria-pressed={sel === p.id} title={`Atribuir estados para ${p.nome.split(" ")[0]} no mapa`} className="flex items-center gap-2.5 text-left">
        <span className="rounded-full ring-2 ring-offset-2 ring-offset-[var(--v2-sup)]" style={{ ["--tw-ring-color" as string]: sel === p.id ? cor(p.id) : "transparent" }}><Avatar a={{ userId: p.id, nome: p.nome }} tamanho={28} /></span>
        <b className="font-semibold text-[var(--v2-tinta)]">{p.nome}</b>
      </button>
    ) },
    { chave: "u", titulo: "Estados", celula: (p) => p.ufs.length ? <div className="flex flex-wrap gap-1">{p.ufs.map((u) => <span key={u} className="rounded-full bg-[var(--v2-hover)] px-2 py-0.5 text-[11px] font-semibold text-[var(--v2-mudo)]">{u}</span>)}</div> : <span className="text-[var(--v2-fraco)]">Sem estados</span> },
    { chave: "c", titulo: "Cidades", celula: (p) => <span className="tabular-nums">{p.cidades ? nf(p.cidades) : "—"}</span> },
    { chave: "g", titulo: "Preenchido", celula: (p) => p.pct < 0 ? <span className="text-[var(--v2-fraco)]">—</span> : <div className="flex min-w-[130px] items-center gap-2.5"><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--v2-hover)]"><i className={`block h-full rounded-full ${p.pct >= 80 ? "bg-[var(--v2-verde)]" : "bg-[var(--v2-pri)]"}`} style={{ width: `${p.pct}%` }} /></span><span className="w-9 text-xs tabular-nums text-[var(--v2-mudo)]">{p.pct}%</span></div> },
  ];

  return (
    <div className="mx-auto grid max-w-[1280px] items-start gap-4 xl:grid-cols-[1.4fr_1fr]">
      <TabelaPadrao
        linhas={pessoas}
        colunas={colunas}
        chaveDa={(p) => p.id}
        buscaEm={(p) => `${p.nome} ${p.ufs.join(" ")}`}
        placeholder="Buscar pessoa ou estado…"
        filtros={[{ chave: "t", titulo: "Território", opcoes: [["com", "Com estados"], ["sem", "Sem estados"]], valor: (p) => (p.ufs.length ? "com" : "sem") }]}
        ordens={[{ chave: "nome", titulo: "Nome (A–Z)", valor: (p) => p.nome.toLowerCase() }, { chave: "ufs", titulo: "Estados", valor: (p) => p.ufs.length }, { chave: "cid", titulo: "Cidades", valor: (p) => p.cidades }, { chave: "prog", titulo: "Preenchido", valor: (p) => p.pct }]}
        acoes={livres.length ? <span className="rounded-full bg-[var(--v2-ambar-suave)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--v2-ambar)]">{livres.length} estados sem responsável</span> : <span className="rounded-full bg-[var(--v2-verde-suave)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--v2-verde)]">Todos os estados têm responsável</span>}
        vazio="Ninguém encontrado."
      />
      <section className="rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-4">
        {atual ? (
          <div className="mb-3 flex items-center gap-3"><Avatar a={{ userId: atual.id, nome: atual.nome }} tamanho={32} /><div><small className="block text-[11px] uppercase tracking-[0.05em] text-[var(--v2-fraco)]">Atribuindo para</small><b className="font-semibold text-[var(--v2-tinta)]">{atual.nome}</b></div></div>
        ) : <p className="mb-3 text-[var(--v2-fraco)]">Ninguém na equipe ainda.</p>}
        <div className="grid max-w-[460px] grid-cols-8 gap-[5px]" style={{ gridTemplateRows: "repeat(9,auto)" }}>
          {Object.entries(UF_GRADE).map(([u, [c, r]]) => {
            const d = donos(u), meu = atual ? d.some((x) => x.id === atual.id) : false;
            return (
              <button key={u} type="button" onClick={() => clicar(u)} title={d.length ? `${u}: ${d.map((x) => x.nome).join(", ")}${meu ? " · clique para tirar" : ""}` : `${u}: sem responsável · clique para dar a ${atual?.nome.split(" ")[0] || ""}`}
                className={`relative grid aspect-square place-items-center rounded-[10px] border border-[var(--v2-linha)] p-0 text-[12px] font-bold hover:outline hover:outline-2 hover:outline-[var(--v2-pri)] ${meu ? "outline outline-2 outline-offset-1 outline-[var(--v2-pri)]" : ""}`}
                style={{ gridColumn: c + 1, gridRow: r + 1, background: d.length ? cor(d[0].id) : "var(--v2-hover)", color: d.length ? "#fff" : "var(--v2-tinta)" }}>
                {u}{d.length > 1 && <small className="absolute bottom-[3px] text-[9px] font-medium opacity-90">+{d.length - 1}</small>}
              </button>
            );
          })}
        </div>
        {livres.length > 0 && atual && (
          <div className="mt-4"><small className="mb-1.5 block text-[11px] uppercase tracking-[0.05em] text-[var(--v2-fraco)]">Sem responsável</small>
            <div className="flex flex-wrap gap-1.5">{livres.map((u) => <button key={u} type="button" onClick={() => clicar(u)} title={`Dar ${u} para ${atual.nome.split(" ")[0]}`} className="rounded-full border border-dashed border-[var(--v2-fraco)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--v2-mudo)] hover:border-[var(--v2-pri)] hover:text-[var(--v2-tinta)]">{u}</button>)}</div>
          </div>
        )}
        <p className="mt-4 border-t border-[var(--v2-linha)] pt-2.5 text-xs text-[var(--v2-fraco)]">Clique num estado para dar a quem está selecionado; clique de novo para tirar. O território sai das metas de preenchimento.</p>
      </section>
      {dar && atual && <DarEstado uf={dar} pessoa={atual} planilhas={planilhas.filter((p) => p.ufs.includes(dar))} onFechar={() => setDar(null)} onFeito={() => { setDar(null); carregar(); toast.success(`${dar} agora é de ${atual.nome.split(" ")[0]}.`, "A meta já aparece para a pessoa."); }} />}
    </div>
  );
}

function DarEstado({ uf, pessoa, planilhas, onFechar, onFeito }: { uf: string; pessoa: Pessoa; planilhas: Planilha[]; onFechar: () => void; onFeito: () => void }) {
  const toast = useToast();
  const [baseId, setBaseId] = useState(planilhas[0]?.id || "");
  const [qtd, setQtd] = useState(150);
  const [periodo, setPeriodo] = useState<"dia" | "semana" | "mes">("semana");
  const [salvando, setSalvando] = useState(false);
  const campo = "h-[38px] w-full rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3 text-[13.5px] text-[var(--v2-texto)] outline-none focus:border-[var(--v2-pri)]";
  async function salvar() {
    setSalvando(true);
    const nomeBase = planilhas.find((p) => p.id === baseId)?.nome || "";
    const r = await fetch(apiPath("/api/v2/metas"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome: `Território ${uf} · ${nomeBase}`, conta: "linhas", qtd, periodo, para: "marcadas", pessoas: [pessoa.id], baseId, estado: uf }) }).catch(() => null);
    setSalvando(false);
    if (!r?.ok) { toast.error("Não foi possível dar o estado.", (await r?.json().catch(() => ({})))?.error || ""); return; }
    onFeito();
  }
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[rgba(13,33,73,.35)] p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div role="dialog" aria-modal="true" aria-label={`Dar ${uf}`} className="w-[min(440px,100%)] rounded-[16px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-5 shadow-2xl">
        <h2 className="text-[17px] font-semibold text-[var(--v2-tinta)]">Dar {uf} para {pessoa.nome.split(" ")[0]}</h2>
        <p className="mb-4 mt-1 text-[13px] text-[var(--v2-mudo)]">Cria a meta de preenchimento dela neste estado.</p>
        <label className="mb-3 grid gap-1 text-xs font-medium text-[var(--v2-mudo)]">Planilha<select value={baseId} onChange={(e) => setBaseId(e.target.value)} className={campo}>{planilhas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
        <div className="mb-1 grid grid-cols-[120px_1fr] gap-3">
          <label className="grid gap-1 text-xs font-medium text-[var(--v2-mudo)]">Linhas<input type="number" min={1} value={qtd} onChange={(e) => setQtd(Math.max(1, Number(e.target.value) || 1))} className={campo} /></label>
          <label className="grid gap-1 text-xs font-medium text-[var(--v2-mudo)]">Por<select value={periodo} onChange={(e) => setPeriodo(e.target.value as typeof periodo)} className={campo}><option value="dia">Dia</option><option value="semana">Semana</option><option value="mes">Mês</option></select></label>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onFechar} className="h-[38px] rounded-[10px] border border-[var(--v2-linha)] px-3.5 font-medium text-[var(--v2-mudo)]">Cancelar</button>
          <button type="button" onClick={salvar} disabled={salvando || !baseId} className="h-[38px] rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)] disabled:opacity-50">Dar {uf}</button>
        </div>
      </div>
    </div>
  );
}
