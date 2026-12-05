import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { currentRole } from "@/lib/current-role";
import { isAdmin } from "@/lib/permissions";
import { dadosRelatorio } from "@/lib/v2-relatorios";
import { minSeg } from "@/lib/v2-ldr-calc";
import RelFiltros from "@/components/v2/RelFiltros";
import Avatar from "@/components/v2/Avatar";
import { Painel, Numero, Barra, Selo, nf } from "@/components/v2/painel";

export const dynamic = "force-dynamic";

const DIA = 864e5;
const PER: [string, string][] = [["7", "Últimos 7 dias"], ["mes", "Mês atual"], ["30", "Últimos 30 dias"]];
const ORD: [string, string][] = [["linhas", "Ordenar por linhas"], ["qualidade", "Ordenar por qualidade"], ["meta", "Ordenar por % da meta"]];
const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function Barras({ v, de }: { v: number[]; de: Date }) {
  const mx = Math.max(...v, 1), W = 420, L = 34, bw = (W - L - 6) / v.length, mostrar = v.length <= 10;
  return (
    <svg viewBox={`0 0 ${W} 190`} width="100%" role="img" aria-label="Linhas por dia">
      <g stroke="var(--v2-linha)">{[150, 100, 50].map((y) => <line key={y} x1={L} x2={W - 6} y1={y} y2={y} />)}</g>
      {v.map((n, i) => {
        const h = (n / mx) * 110, x = L + i * bw, d = new Date(de.getTime() + i * DIA), topo = n === mx && n > 0;
        return (
          <g key={i}>
            <rect x={x + bw * 0.2} y={150 - h} width={bw * 0.6} height={h} rx={Math.min(5, bw * 0.2)} fill={topo ? "var(--v2-verde)" : "var(--v2-pri)"}><title>{`${d.toLocaleDateString("pt-BR")}: ${n} linhas`}</title></rect>
            {mostrar && <><text x={x + bw / 2} y={144 - h} textAnchor="middle" fontSize="11" fill="var(--v2-texto)">{n}</text><text x={x + bw / 2} y="168" textAnchor="middle" fontSize="11" fill="var(--v2-mudo)">{SEMANA[d.getDay()]}</text></>}
          </g>
        );
      })}
    </svg>
  );
}

const pos = (i: number) => {
  const cor = i === 0 ? "bg-[#f5c542] text-[#5b4300]" : i === 1 ? "bg-[#d5dbe3] text-[#3c4656]" : i === 2 ? "bg-[#e8b48a] text-[#5a2e0e]" : "text-[var(--v2-fraco)]";
  return <span className={`inline-grid h-7 w-7 place-items-center rounded-full text-[12px] font-bold ${cor}`}>{i + 1}º</span>;
};

// Gestão › Relatórios (admin), como na maquete: abas Geral e Ranking.
export default async function RelatoriosPagina({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await auth();
  if (!isAdmin((await currentRole(session)) || "ldr")) redirect("/v2");
  const sp = await searchParams;
  const aba = sp.aba === "ranking" ? "ranking" : "geral";
  const per = PER.some(([k]) => k === sp.per) ? sp.per! : "7";
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const ate = new Date(hoje.getTime() + DIA);
  const de = per === "mes" ? new Date(hoje.getFullYear(), hoje.getMonth(), 1) : new Date(ate.getTime() - (per === "30" ? 30 : 7) * DIA);
  const d = await dadosRelatorio({ de, ate, orgao: sp.orgao || null, pessoa: aba === "geral" ? sp.pessoa || null : null });
  const ord = ORD.some(([k]) => k === sp.ord) ? sp.ord! : "linhas";
  const ranking = [...d.ranking].sort((a, b) => ord === "qualidade" ? (b.qualidade ?? -1) - (a.qualidade ?? -1) : ord === "meta" ? (b.pct ?? -1) - (a.pct ?? -1) : b.linhas - a.linhas);
  const q = (k: string, v: string) => { const u = new URLSearchParams(Object.entries(sp).filter(([, x]) => x) as [string, string][]); u.set(k, v); if (k === "aba") { u.delete("pessoa"); u.delete("ord"); } return `?${u}`; };
  const filtrosBase = [
    { nome: "per", rotulo: "Período", valor: per, ops: PER },
    { nome: "orgao", rotulo: "Órgão", valor: sp.orgao || "", ops: [["", "Todos os órgãos"], ...d.orgaos.map((o) => [o, o] as [string, string])] as [string, string][] },
  ];

  return (
    <div className="mx-auto max-w-[1280px]">
      <div role="tablist" aria-label="Relatórios" className="mb-4 inline-flex rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-[3px] print:hidden">
        {([["geral", "Geral"], ["ranking", "Ranking"]] as const).map(([k, t]) => <Link key={k} href={q("aba", k)} role="tab" aria-selected={aba === k} className={`inline-flex h-8 items-center rounded-lg px-3 font-medium ${aba === k ? "bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "text-[var(--v2-mudo)] hover:text-[var(--v2-tinta)]"}`}>{t}</Link>)}
      </div>

      {aba === "geral" ? (
        <>
          <RelFiltros pdf filtros={[...filtrosBase, { nome: "pessoa", rotulo: "Pessoa", valor: sp.pessoa || "", ops: [["", "Toda a equipe"], ...d.pessoas.map((p) => [p.id, p.nome] as [string, string])] }]}
            csv={{ arquivo: `relatorio-${per}.csv`, linhas: [["Dia", "Linhas"], ...d.serie.map((n, i) => [new Date(de.getTime() + i * DIA).toLocaleDateString("pt-BR"), n])] }} />
          <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Numero rotulo="Linhas concluídas" valor={nf(d.total)} contexto={d.dif === null ? "Sem período anterior para comparar" : `${d.dif >= 0 ? "+" : ""}${d.dif}% sobre o período anterior`} />
            <Numero rotulo="Qualidade" valor={d.qualidade === null ? "—" : `${d.qualidade}%`} contexto="Linhas sem escrita suspeita" />
            <Numero rotulo="Refeitas" valor={nf(d.refeitas)} contexto={`${String(d.pctRefeitas).replace(".", ",")}% do total`} />
            <Numero rotulo="Tempo por linha" valor={minSeg(d.tempo)} contexto="Mediana da equipe" />
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Painel titulo="Linhas por dia"><Barras v={d.serie} de={de} /><p className="mt-3 border-t border-[var(--v2-linha)] pt-2.5 text-xs text-[var(--v2-fraco)]">Fonte: linhas que passaram de incompleta para completa em cada dia.</p></Painel>
            <Painel titulo="Relatório agendado">
              <label className="mb-3 grid gap-1 text-xs font-medium text-[var(--v2-mudo)]">Frequência<select disabled className="h-[38px] rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-hover)] px-3 text-[13px]"><option>Toda segunda, 8h</option></select></label>
              <label className="mb-3 grid gap-1 text-xs font-medium text-[var(--v2-mudo)]">Destinatários<input disabled placeholder="e-mails separados por vírgula" className="h-[38px] rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-hover)] px-3 text-[13px]" /></label>
              <button type="button" disabled className="h-[38px] rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)] opacity-50">Agendar envio por e-mail</button>
              <p className="mt-3 border-t border-[var(--v2-linha)] pt-2.5 text-xs text-[var(--v2-fraco)]">O envio por e-mail chega com as integrações (Fase 3). Por enquanto, use Exportar PDF ou CSV.</p>
            </Painel>
          </div>
        </>
      ) : (
        <>
          <RelFiltros filtros={[...filtrosBase, { nome: "ord", rotulo: "Ordenar", valor: ord, ops: ORD }]}
            csv={{ arquivo: `ranking-${per}.csv`, linhas: [["Posição", "Pessoa", "Linhas", "% da meta", "Qualidade", "Refeitas", "Tempo por linha", "Tendência"], ...ranking.map((r, i) => [i + 1, r.nome, r.linhas, r.pct === null ? "" : `${r.pct}%`, r.qualidade === null ? "" : `${r.qualidade}%`, r.refeitas, minSeg(r.tempo), r.tendencia === null ? "" : `${r.tendencia}%`])] }} />
          <section className="overflow-x-auto rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)]">
            <table className="v2-tabela w-full text-left">
              <thead><tr>{["#", "Pessoa", "Linhas", "% da meta", "Qualidade", "Refeitas", "Tempo por linha", "Tendência"].map((t) => <th key={t} className="whitespace-nowrap border-b border-[var(--v2-linha)] px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--v2-fraco)]">{t}</th>)}</tr></thead>
              <tbody>
                {ranking.length === 0 && <tr><td colSpan={8} className="py-10 text-center text-[var(--v2-fraco)]">Ninguém na equipe ainda.</td></tr>}
                {ranking.map((r, i) => (
                  <tr key={r.id} className="border-b border-[var(--v2-linha)] last:border-0">
                    <td className="px-3 py-2.5">{pos(i)}</td>
                    <td className="px-3 py-2.5"><span className="flex items-center gap-2.5"><Avatar a={{ userId: r.id, nome: r.nome }} tamanho={28} /><b className="font-semibold text-[var(--v2-tinta)]">{r.nome}</b>{i === 0 && r.linhas > 0 && <Selo cor="g">líder</Selo>}</span></td>
                    <td className="px-3 py-2.5"><b className="tabular-nums text-[var(--v2-tinta)]">{nf(r.linhas)}</b></td>
                    <td className="px-3 py-2.5">{r.pct === null ? <span className="text-[var(--v2-fraco)]">sem meta</span> : <div className="flex min-w-[130px] items-center gap-2.5"><span className="flex-1"><Barra pct={r.pct} verde={r.pct >= 100} /></span><span className="w-10 text-xs tabular-nums text-[var(--v2-mudo)]">{r.pct}%</span></div>}</td>
                    <td className="px-3 py-2.5"><span className={r.qualidade === null ? "text-[var(--v2-fraco)]" : r.qualidade >= 95 ? "font-semibold text-[var(--v2-verde)]" : r.qualidade < 85 ? "font-semibold text-[var(--v2-vermelho)]" : ""}>{r.qualidade === null ? "—" : `${r.qualidade}%`}</span></td>
                    <td className="px-3 py-2.5 tabular-nums">{r.refeitas}</td>
                    <td className="px-3 py-2.5">{minSeg(r.tempo)}</td>
                    <td className="px-3 py-2.5">{r.tendencia === null ? <span className="text-[var(--v2-fraco)]">—</span> : <span className={`text-xs font-semibold ${r.tendencia >= 0 ? "text-[var(--v2-verde)]" : "text-[var(--v2-vermelho)]"}`}>{r.tendencia >= 0 ? "▲" : "▼"} {Math.abs(r.tendencia)}%</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
