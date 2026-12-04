"use client";

// Bases de Dados (V2), como na maquete: faixa da área da vez, busca, Filtros (área e situação),
// Ordem, Lista (padrão, árvore órgão → regiões) ou Cards, próximas bases e Novo órgão (admin).
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiPath } from "@/lib/path";
import { useToast } from "@/components/Toast";
import Icone from "@/components/v2/Icone";
import Avatar from "@/components/v2/Avatar";
import type { PlanilhaV2 } from "@/lib/v2-bases";

type AreaMin = { id: string; nome: string; icone: string; pct: number; metaPct: number; situacao: "ok" | "vez" | "fila" };
type Espera = { id: string; nome: string; em: string };
type Ordem = { k: "nome" | "completas" | "atualizadas" | "editada"; dir: 1 | -1 };

const ORDENS: [Ordem["k"], string][] = [["nome", "Nome (A–Z)"], ["completas", "Completas"], ["atualizadas", "Atualizadas"], ["editada", "Última edição"]];
const SIT: Record<string, [string, string]> = {
  iniciando: ["Iniciando", "bg-[var(--v2-ambar-suave)] text-[var(--v2-ambar)]"],
  andamento: ["Em andamento", "bg-[var(--v2-pri-suave)] text-[var(--v2-tinta)]"],
  quase: ["Quase lá", "bg-[var(--v2-verde-suave)] text-[var(--v2-verde)]"],
};
const sitDe = (pct: number) => (pct >= 60 ? "quase" : pct >= 30 ? "andamento" : "iniciando");
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const nf = (n: number) => n.toLocaleString("pt-BR");
function quando(iso: string | null) {
  if (!iso) return "sem edição";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 2) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "ontem" : `há ${d} dias`;
}
const painel = "rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)]";
const botao = "inline-flex h-[38px] items-center gap-2 rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3.5 font-medium text-[var(--v2-mudo)] hover:border-[var(--v2-fraco)] hover:text-[var(--v2-tinta)]";
const chip = (on: boolean) => `rounded-full border px-2.5 py-1 text-xs font-medium ${on ? "border-[var(--v2-pri)] bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "border-[var(--v2-linha)] text-[var(--v2-mudo)] hover:text-[var(--v2-tinta)]"}`;

function Barra({ v, verde }: { v: number; verde: boolean }) {
  return (
    <div className="flex min-w-[130px] items-center gap-2.5">
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--v2-hover)]"><i className={`block h-full rounded-full ${verde ? "bg-[var(--v2-verde)]" : "bg-[var(--v2-pri)]"}`} style={{ width: `${v}%` }} /></span>
      <span className="w-9 text-xs tabular-nums text-[var(--v2-mudo)]">{v}%</span>
    </div>
  );
}
function Pessoas({ lista }: { lista: { id: string; nome: string }[] }) {
  if (!lista.length) return <span className="text-[var(--v2-fraco)]">ninguém agora</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="flex">{lista.slice(0, 3).map((p, i) => <span key={p.id} title={p.nome} className={i ? "-ml-1.5" : ""}><Avatar a={{ userId: p.id, nome: p.nome }} tamanho={24} className="ring-2 ring-[var(--v2-sup)]" /></span>)}</span>
      {lista.length > 3 && <span className="text-xs text-[var(--v2-mudo)]">+{lista.length - 3}</span>}
      <span className="h-2 w-2 rounded-full bg-[var(--v2-verde)] shadow-[0_0_0_3px_var(--v2-verde-suave)]" aria-label="trabalhando agora" />
    </span>
  );
}

export default function BasesV2({ planilhas, areas, janela, espera, admin }: { planilhas: PlanilhaV2[]; areas: AreaMin[]; janela: number; espera: Espera[]; admin: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [fArea, setFArea] = useState("");
  const [fSit, setFSit] = useState("");
  const [ordem, setOrdem] = useState<Ordem>({ k: "nome", dir: 1 });
  const [vista, setVista] = useState<"lista" | "cards">("lista");
  const [pop, setPop] = useState<"f" | "o" | "p" | null>(null);
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const [novoOrgao, setNovoOrgao] = useState<string | null>(null);

  const vez = areas.find((a) => a.situacao === "vez");
  const areaNome = (id: string | null) => areas.find((a) => a.id === id)?.nome ?? "Sem área";

  const grupos = useMemo(() => {
    const t = semAcento(q.trim());
    const ok = planilhas.filter((p) => {
      const pc = pct(p.completas, p.linhas);
      return (!t || semAcento(`${p.orgao} ${p.regiao} ${areaNome(p.areaId)} ${p.agora.map((x) => x.nome).join(" ")}`).includes(t))
        && (!fArea || p.areaId === fArea) && (!fSit || sitDe(pc) === fSit);
    });
    const chave = (p: PlanilhaV2) => ordem.k === "nome" ? semAcento(p.regiao) : ordem.k === "completas" ? pct(p.completas, p.linhas) : ordem.k === "atualizadas" ? pct(p.atualizadas, p.linhas) : -(p.editadaEm ? new Date(p.editadaEm).getTime() : 0);
    const m = new Map<string, PlanilhaV2[]>();
    for (const p of ok) m.set(p.orgao, [...(m.get(p.orgao) || []), p]);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "pt-BR")).map(([orgao, ps]) => [orgao, ps.sort((a, b) => { const x = chave(a), y = chave(b); return (x > y ? 1 : x < y ? -1 : 0) * ordem.dir; })] as const);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planilhas, q, fArea, fSit, ordem, areas]);

  const nFiltros = (fArea ? 1 : 0) + (fSit ? 1 : 0);
  const filtrando = !!(q || nFiltros);

  async function criarOrgao() {
    const nome = (novoOrgao || "").trim();
    if (!nome) return;
    const r = await fetch(apiPath("/api/orgaos"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (!r?.ok) { toast.error("Não foi possível criar o órgão.", d?.error || "Tente de novo."); return; }
    toast.success("Órgão criado.", `${nome}: uma planilha por região.`);
    setNovoOrgao(null);
    router.refresh();
  }

  const areaPill = (id: string | null) => {
    const ehVez = vez && id === vez.id;
    return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${ehVez ? "bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "bg-[var(--v2-hover)] text-[var(--v2-mudo)]"}`}>{ehVez && "⚡"}{areaNome(id)}</span>;
  };

  return (
    <div className="mx-auto max-w-[1280px]">
      {vez && (
        <section className={`${painel} mb-4 flex flex-wrap items-center gap-4 px-4 py-3`}>
          <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-[var(--v2-pri-suave)] text-[var(--v2-tinta)]"><Icone nome={(vez.icone as "casa") || "alvo"} tamanho={18} /></span>
          <div><small className="block text-[11px] uppercase tracking-[0.05em] text-[var(--v2-fraco)]">Área da vez</small><b className="text-[15px] font-semibold text-[var(--v2-tinta)]">{vez.nome}</b></div>
          <div className="flex min-w-[220px] flex-1 items-center gap-3">
            <span className="h-1.5 max-w-[320px] flex-1 overflow-hidden rounded-full bg-[var(--v2-hover)]"><i className="block h-full rounded-full bg-[var(--v2-pri)]" style={{ width: `${Math.min(100, (vez.pct / vez.metaPct) * 100)}%` }} /></span>
            <span className="whitespace-nowrap text-[12.5px] text-[var(--v2-mudo)]"><b className="text-[var(--v2-tinta)]">{vez.pct}%</b> atualizado de {vez.metaPct}%</span>
          </div>
          <button type="button" onClick={() => setFArea(fArea === vez.id ? "" : vez.id)} className={`${botao} h-[34px] ${fArea === vez.id ? "!border-[var(--v2-pri)] !bg-[var(--v2-pri)] !text-[var(--v2-pri-txt)]" : ""}`}>
            {fArea === vez.id ? "Mostrar todas" : "Só planilhas da vez"}
          </button>
        </section>
      )}

      {pop && <div className="fixed inset-0 z-30" aria-hidden="true" onClick={() => setPop(null)} />}
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <label className="flex h-[38px] min-w-[200px] flex-1 basis-[260px] items-center gap-2 rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3 text-[var(--v2-fraco)] focus-within:border-[var(--v2-pri)]">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar órgão, região, área ou pessoa…" aria-label="Buscar bases" className="min-w-0 flex-1 bg-transparent text-[var(--v2-texto)] outline-none placeholder:text-[var(--v2-fraco)]" />
        </label>
        <div className="relative">
          <button type="button" className={botao} aria-expanded={pop === "f"} onClick={() => setPop(pop === "f" ? null : "f")}>
            Filtros{nFiltros > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[var(--v2-pri)] px-1.5 text-[11px] font-bold text-[var(--v2-pri-txt)]">{nFiltros}</span>}
          </button>
          {pop === "f" && (
            <div role="dialog" aria-label="Filtros" className={`${painel} absolute left-0 top-11 z-40 w-[320px] p-3.5 shadow-lg`}>
              <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[var(--v2-fraco)]">Área</div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className={chip(!fArea)} onClick={() => setFArea("")}>Todas</button>
                {areas.map((a) => <button key={a.id} type="button" className={chip(fArea === a.id)} onClick={() => setFArea(a.id)}>{a.nome}{a.situacao === "vez" ? " · da vez" : ""}</button>)}
              </div>
              <div className="mb-1.5 mt-3 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[var(--v2-fraco)]">Situação</div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className={chip(!fSit)} onClick={() => setFSit("")}>Todas</button>
                {Object.entries(SIT).map(([k, [t]]) => <button key={k} type="button" className={chip(fSit === k)} onClick={() => setFSit(k)}>{t}</button>)}
              </div>
              <div className="mt-3 flex justify-end border-t border-[var(--v2-linha)] pt-2.5"><button type="button" onClick={() => { setFArea(""); setFSit(""); }} className="rounded-lg px-2.5 py-1 text-xs font-semibold text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)]">Limpar</button></div>
            </div>
          )}
        </div>
        <div className="relative">
          <button type="button" className={botao} aria-expanded={pop === "o"} onClick={() => setPop(pop === "o" ? null : "o")}>Ordem: {ORDENS.find((o) => o[0] === ordem.k)?.[1]}</button>
          {pop === "o" && (
            <div role="dialog" aria-label="Ordenar" className={`${painel} absolute left-0 top-11 z-40 w-[300px] p-3.5 shadow-lg`}>
              <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[var(--v2-fraco)]">Ordenar por</div>
              <div className="flex flex-wrap gap-1.5">{ORDENS.map(([k, t]) => <button key={k} type="button" className={chip(ordem.k === k)} onClick={() => setOrdem({ ...ordem, k })}>{t}</button>)}</div>
              <div className="mb-1.5 mt-3 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[var(--v2-fraco)]">Direção</div>
              <div className="flex gap-1.5">{([[1, "Crescente"], [-1, "Decrescente"]] as const).map(([d, t]) => <button key={d} type="button" className={chip(ordem.dir === d)} onClick={() => setOrdem({ ...ordem, dir: d })}>{t}</button>)}</div>
            </div>
          )}
        </div>
        <span className="flex-1" />
        <div role="group" aria-label="Visualização" className="inline-flex rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-[3px]">
          {([["lista", "Lista"], ["cards", "Cards"]] as const).map(([k, t]) => (
            <button key={k} type="button" aria-pressed={vista === k} onClick={() => setVista(k)} className={`h-8 rounded-lg px-3 font-medium ${vista === k ? "bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "text-[var(--v2-mudo)] hover:text-[var(--v2-tinta)]"}`}>{t}</button>
          ))}
        </div>
        <div className="relative">
          <button type="button" onClick={() => setPop(pop === "p" ? null : "p")} aria-label={`Próximas bases (${espera.length})`} title="Próximas bases" className="relative grid h-[38px] w-[38px] place-items-center rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] text-[var(--v2-mudo)] hover:text-[var(--v2-tinta)]">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></svg>
            {espera.length > 0 && <span className="absolute -right-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[var(--v2-pri)] px-1 text-[10px] font-bold text-[var(--v2-pri-txt)]">{espera.length}</span>}
          </button>
          {pop === "p" && (
            <div role="dialog" aria-label="Próximas bases" className={`${painel} absolute right-0 top-11 z-40 w-[300px] p-3 shadow-lg`}>
              <b className="mb-2 block text-[var(--v2-tinta)]">Próximas bases</b>
              {espera.length === 0 ? <p className="py-3 text-center text-[var(--v2-fraco)]">Nenhuma base na espera.</p> : espera.map((e) => <div key={e.id} className="border-b border-[var(--v2-linha)] py-2 last:border-0 text-[var(--v2-texto)]">{e.nome}<small className="block text-[var(--v2-fraco)]">desde {new Date(e.em).toLocaleDateString("pt-BR")}</small></div>)}
            </div>
          )}
        </div>
        {admin && <button type="button" onClick={() => setNovoOrgao("")} className="inline-flex h-[38px] items-center gap-2 rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)]">+ Novo órgão</button>}
      </div>

      {novoOrgao !== null && (
        <div className={`${painel} mb-4 flex flex-wrap items-end gap-3 p-4`}>
          <label className="grid gap-1 text-xs text-[var(--v2-mudo)]">Nome do órgão<input autoFocus value={novoOrgao} onChange={(e) => setNovoOrgao(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") criarOrgao(); }} placeholder="Ex.: Secretaria Municipal de Cultura" className="h-[38px] w-80 rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3 text-[var(--v2-texto)] outline-none focus:border-[var(--v2-pri)]" /></label>
          <button type="button" onClick={criarOrgao} className="h-[38px] rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)]">Criar (uma planilha por região)</button>
          <button type="button" onClick={() => setNovoOrgao(null)} className="h-[38px] rounded-[10px] border border-[var(--v2-linha)] px-3.5 text-[var(--v2-mudo)]">Cancelar</button>
        </div>
      )}

      {grupos.length === 0 ? (
        <div className={`${painel} p-10 text-center text-[var(--v2-fraco)]`}>Nenhuma base com esse filtro.</div>
      ) : vista === "lista" ? (
        <>
          <div className={`${painel} overflow-x-auto`}>
            <table className="v2-tabela w-full text-left">
              <thead><tr>{["Órgão e regiões", "Área", "Completas", "Atualizadas", "Agora", "Situação", ""].map((t, i) => <th key={i} className="whitespace-nowrap border-b border-[var(--v2-linha)] px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--v2-fraco)]">{t}</th>)}</tr></thead>
              <tbody>
                {grupos.map(([orgao, ps]) => {
                  const lin = ps.reduce((a, p) => a + p.linhas, 0), comp = ps.reduce((a, p) => a + p.completas, 0), at = ps.reduce((a, p) => a + p.atualizadas, 0);
                  const aberto = filtrando || !fechados.has(orgao);
                  const agora = [...new Map(ps.flatMap((p) => p.agora).map((x) => [x.id, x])).values()];
                  const pc = pct(comp, lin);
                  return [
                    <tr key={orgao} className="cursor-pointer border-b border-[var(--v2-linha)] hover:bg-[var(--v2-hover)]" aria-expanded={aberto}
                      onClick={() => setFechados((s) => { const n = new Set(s); if (n.has(orgao)) n.delete(orgao); else n.add(orgao); return n; })}>
                      <td className="px-3 py-2.5"><span className="flex items-center gap-2"><span className="text-[var(--v2-fraco)]">{aberto ? "▾" : "▸"}</span><b className="font-semibold text-[var(--v2-tinta)]">{orgao}</b><span className="rounded-full bg-[var(--v2-hover)] px-2 text-[11px] font-bold text-[var(--v2-mudo)]">{ps.length}</span></span></td>
                      <td />
                      <td className="px-3 py-2.5">{lin ? <Barra v={pc} verde={pc >= 60} /> : <span className="text-[var(--v2-fraco)]">—</span>}</td>
                      <td className="px-3 py-2.5">{lin ? <Barra v={pct(at, lin)} verde={pct(at, lin) >= 90} /> : "—"}</td>
                      <td className="px-3 py-2.5"><Pessoas lista={agora} /></td>
                      <td className="px-3 py-2.5">{lin ? <span className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${SIT[sitDe(pc)][1]}`}>{SIT[sitDe(pc)][0]}</span> : <span className="rounded-full bg-[var(--v2-hover)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--v2-mudo)]">Sem linhas</span>}</td>
                      <td />
                    </tr>,
                    ...(aberto ? ps.map((p) => {
                      const c = pct(p.completas, p.linhas), a = pct(p.atualizadas, p.linhas);
                      return (
                        <tr key={p.id} onClick={() => router.push(`/v2/bases/${p.id}`)} className={`cursor-pointer border-b border-[var(--v2-linha)] hover:bg-[var(--v2-hover)] ${vez && p.areaId === vez.id ? "bg-[var(--v2-pri-suave)]/60" : ""}`}>
                          <td className="py-2.5 pl-10 pr-3"><Link href={`/v2/bases/${p.id}`} onClick={(e) => e.stopPropagation()} className="block font-semibold text-[var(--v2-tinta)] hover:underline">{p.regiao}</Link><small className="text-[var(--v2-fraco)]">editada {quando(p.editadaEm)}</small></td>
                          <td className="px-3 py-2.5">{areaPill(p.areaId)}</td>
                          <td className="px-3 py-2.5"><Barra v={c} verde={c >= 60} /></td>
                          <td className="px-3 py-2.5"><Barra v={a} verde={a >= 90} /></td>
                          <td className="px-3 py-2.5"><Pessoas lista={p.agora} /></td>
                          <td className="px-3 py-2.5"><span className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${SIT[sitDe(c)][1]}`}>{SIT[sitDe(c)][0]}</span></td>
                          <td className="px-3 py-2.5 text-[var(--v2-fraco)]"><Icone nome="seta" tamanho={16} /></td>
                        </tr>
                      );
                    }) : []),
                  ];
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-[var(--v2-fraco)]">Completas: linha com os campos obrigatórios. Atualizadas: confirmada nos últimos {janela} meses.</p>
        </>
      ) : (
        grupos.map(([orgao, ps]) => {
          const lin = ps.reduce((a, p) => a + p.linhas, 0), comp = ps.reduce((a, p) => a + p.completas, 0);
          return (
            <section key={orgao} className="mb-6">
              <div className="mb-2.5 flex items-baseline gap-3"><h2 className="text-[16px] font-semibold text-[var(--v2-tinta)]">{orgao}</h2><span className="text-[12.5px] text-[var(--v2-mudo)]">{ps.length} {ps.length === 1 ? "planilha" : "planilhas"} · {nf(comp)} de {nf(lin)} linhas · {pct(comp, lin)}%</span></div>
              <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
                {ps.map((p) => {
                  const c = pct(p.completas, p.linhas), a = pct(p.atualizadas, p.linhas), daVez = vez && p.areaId === vez.id;
                  return (
                    <Link key={p.id} href={`/v2/bases/${p.id}`} className={`${painel} block p-4 hover:border-[var(--v2-fraco)] ${daVez ? "!border-[var(--v2-pri)] shadow-[inset_0_0_0_1px_var(--v2-pri)]" : ""}`}>
                      <div className="mb-2 flex items-center gap-2"><b className="flex-1 truncate font-semibold text-[var(--v2-tinta)]">{p.regiao}</b><span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${SIT[sitDe(c)][1]}`}>{SIT[sitDe(c)][0]}</span></div>
                      <div className="mb-2 flex items-center gap-2">{areaPill(p.areaId)}<span className="flex-1" />{p.agora.length > 0 && <Pessoas lista={p.agora} />}</div>
                      <div className="grid grid-cols-[86px_1fr] items-center gap-x-2 gap-y-1.5 text-[11.5px] text-[var(--v2-mudo)]"><span>Completas</span><Barra v={c} verde={c >= 60} /><span>Atualizadas</span><Barra v={a} verde={a >= 90} /></div>
                      <small className="mt-2 block text-[var(--v2-fraco)]">{nf(p.completas)} de {nf(p.linhas)} linhas · editada {quando(p.editadaEm)}</small>
                    </Link>
                  );
                })}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
