import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { currentRole } from "@/lib/current-role";
import { isAdmin } from "@/lib/permissions";
import { dadosPainel } from "@/lib/v2-painel";
import { saudacao } from "@/lib/v2-meu-dia";
import Avatar from "@/components/v2/Avatar";
import MapaUF from "@/components/v2/MapaUF";
import { Painel, Barra, Selo, nf } from "@/components/v2/painel";

export const dynamic = "force-dynamic";

const quando = (iso: string | null) => {
  if (!iso) return "sem atividade na semana";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 2) return "agora";
  if (min < 60) return `há ${min} min`;
  const d = new Date(iso);
  return min < 24 * 60 && d.getDate() === new Date().getDate() ? `sem atividade desde ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : `última em ${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}`;
};
const RITMO = { ok: ["g", "no ritmo"], atencao: ["a", "atenção"], atrasada: ["r", "atrasada"], semmeta: ["n", "sem meta"] } as const;
const dm = (ate: string) => ate.split("-").reverse().slice(0, 2).join("/");

// Painel da equipe (V2, admin), como na maquete.
export default async function PainelPagina() {
  const session = await auth();
  const papel = (await currentRole(session)) || "ldr";
  if (!isAdmin(papel)) redirect("/v2");
  const me = { id: (session?.user as { id?: string } | undefined)?.id || "", nome: session?.user?.name || session?.user?.email || "Você" };
  const d = await dadosPainel(me);
  const pc = d.meta ? (d.tot / d.meta) * 100 : 0;
  return (
    <div className="mx-auto max-w-[1280px]">
      <section className="mb-4 grid items-center gap-6 rounded-2xl bg-[var(--v2-pri)] px-6 py-5 text-[var(--v2-pri-txt)] lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
        <div>
          <span className="text-[12.5px] opacity-75">{saudacao()}, {me.nome.split(" ")[0]}</span>
          <h2 className="mb-3 mt-1 text-[20px] font-semibold">A equipe fez <b>{nf(d.tot)}{d.meta ? ` de ${nf(d.meta)}` : ""}</b> linhas hoje</h2>
          {d.meta > 0 && (
            <div className="flex max-w-[380px] items-center gap-3">
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20"><i className="block h-full rounded-full bg-white" style={{ width: `${Math.min(100, pc)}%` }} /></span>
              <span className="whitespace-nowrap text-[12.5px] opacity-85">Projeção: {nf(d.projecao)} · {d.projecao >= d.meta ? "no ritmo" : "abaixo do ritmo"}</span>
            </div>
          )}
        </div>
        <div className="min-w-0 border-white/20 lg:border-l lg:pl-6">
          <small className="block text-[11px] uppercase tracking-[0.06em] opacity-65">Área da vez</small>
          {d.vez ? <><b className="my-0.5 block text-[16px] font-semibold">{d.vez.nome} · {d.vez.pct}%</b><span className="text-[12.5px] opacity-80">Meta {d.vez.metaPct}%{d.vez.proxima ? ` · próxima: ${d.vez.proxima}` : ""}</span></> : <b className="text-[16px] font-semibold">Todas na meta</b>}
        </div>
        <div className="min-w-0 border-white/20 lg:border-l lg:pl-6">
          <small className="block text-[11px] uppercase tracking-[0.06em] opacity-65">Pessoas ativas</small>
          <b className="my-0.5 block text-[16px] font-semibold">{d.ativos} de {d.equipe.length}</b>
          <span className="text-[12.5px] opacity-80">{d.equipe.length - d.ativos} sem atividade agora</span>
        </div>
        <Link href="/v2/relatorios" className="inline-flex h-[46px] items-center gap-2.5 whitespace-nowrap rounded-[10px] bg-[var(--v2-sup)] px-[18px] font-semibold text-[var(--v2-tinta)] hover:opacity-90">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>Relatórios
        </Link>
      </section>

      <Painel titulo={<span className="flex items-center gap-3">Equipe agora<span className="flex-1" /><Selo cor="g">atualizado às {new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</Selo></span>} className="mb-4">
        <div className="overflow-x-auto">
          <table className="v2-tabela w-full text-left">
            <thead><tr>{["Pessoa", "Hoje", "Progresso", "Projeção", "Última atividade", "Situação"].map((t) => <th key={t} className="whitespace-nowrap border-b border-[var(--v2-linha)] px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--v2-fraco)]">{t}</th>)}</tr></thead>
            <tbody>
              {d.equipe.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-[var(--v2-fraco)]">Ninguém na equipe ainda.</td></tr>}
              {d.equipe.map((p) => {
                const sem = !p.ultima || Date.now() - new Date(p.ultima).getTime() > 60 * 60000;
                return (
                  <tr key={p.id} className="border-b border-[var(--v2-linha)] last:border-0">
                    <td className="px-3 py-2.5"><span className="flex items-center gap-2.5"><Avatar a={{ userId: p.id, nome: p.nome }} tamanho={28} /><b className="font-semibold text-[var(--v2-tinta)]">{p.nome}</b></span></td>
                    <td className="px-3 py-2.5 tabular-nums"><b className="text-[var(--v2-tinta)]">{p.feito}</b>{p.meta > 0 && <span className="text-[var(--v2-fraco)]">/{p.meta}</span>}</td>
                    <td className="px-3 py-2.5"><div className="min-w-[120px]">{p.meta > 0 ? <Barra pct={(p.feito / p.meta) * 100} verde={p.feito >= p.meta} /> : <span className="text-[var(--v2-fraco)]">—</span>}</div></td>
                    <td className="px-3 py-2.5 tabular-nums">{p.projecao}</td>
                    <td className={`px-3 py-2.5 ${sem ? "text-[var(--v2-vermelho)]" : "text-[var(--v2-mudo)]"}`}>{quando(p.ultima)}</td>
                    <td className="px-3 py-2.5"><Selo cor={RITMO[p.ritmo][0]}>{RITMO[p.ritmo][1]}</Selo></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Painel>

      <div className="grid items-start gap-4 lg:grid-cols-[1.65fr_1fr]">
        <div className="grid gap-4">
          <Painel titulo={<span className="flex items-center gap-3">Prazos próximos<span className="flex-1" /><Link href="/v2/prazos" className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--v2-linha)] px-3 text-[12.5px] font-medium text-[var(--v2-texto)]">Ver todos ›</Link></span>}>
            {d.prazos.length === 0 ? <p className="py-4 text-center text-[var(--v2-fraco)]">Nenhum prazo nos próximos dias.</p> : d.prazos.map((p) => (
              <div key={p.id} className="flex items-center gap-3 border-b border-[var(--v2-linha)] py-2.5 last:border-0">
                <div className="min-w-0 flex-1"><b className="block truncate font-semibold text-[var(--v2-tinta)]">{p.titulo}</b><small className="text-[var(--v2-fraco)]">até {dm(p.ate)} · {p.resp?.nome || "Equipe"}</small></div>
                {p.progresso && <span className="w-[120px]"><Barra pct={p.progresso.alvo ? (p.progresso.feito / p.progresso.alvo) * 100 : 0} /></span>}
              </div>
            ))}
          </Painel>
          <Painel titulo="Alertas que pedem decisão">
            {d.alertas.length === 0 ? <p className="py-4 text-center text-[var(--v2-fraco)]">Nada pedindo decisão agora.</p> : d.alertas.map((a, i) => (
              <div key={i} className="flex items-center gap-3 border-b border-[var(--v2-linha)] py-2.5 last:border-0">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${a.cor === "r" ? "bg-[var(--v2-vermelho)]" : a.cor === "a" ? "bg-[var(--v2-ambar)]" : "bg-[var(--v2-fraco)]"}`} />
                <div className="min-w-0 flex-1"><b className="block font-semibold text-[var(--v2-tinta)]">{a.titulo}</b><small className="text-[var(--v2-mudo)]">{a.detalhe}</small></div>
                <Link href={a.link} className="inline-flex h-8 items-center rounded-lg border border-[var(--v2-linha)] px-3 text-[12.5px] font-medium text-[var(--v2-texto)] hover:border-[var(--v2-fraco)]">{a.acao}</Link>
              </div>
            ))}
          </Painel>
        </div>
        <Painel titulo="Mapa do progresso"><MapaUF dados={d.mapa} /></Painel>
      </div>
    </div>
  );
}
