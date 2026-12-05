import { auth } from "@/auth";
import { dadosRanking } from "@/lib/v2-ldr";
import Avatar from "@/components/v2/Avatar";
import { Painel, Selo } from "@/components/v2/painel";

export const dynamic = "force-dynamic";

// Ranking (V2), como na maquete: ranking do dia e suas conquistas, com a sequência atual.
export default async function RankingPagina() {
  const session = await auth();
  const meId = (session?.user as { id?: string } | undefined)?.id || "";
  const { ranking, conquistas, sequencia } = await dadosRanking(meId);
  return (
    <div className="mx-auto grid max-w-[1280px] items-start gap-4 lg:grid-cols-[1.65fr_1fr]">
      <Painel titulo="Ranking do dia">
        {ranking.length === 0 && <p className="py-6 text-center text-[var(--v2-fraco)]">Ninguém da equipe ainda.</p>}
        {ranking.map((p, i) => (
          <div key={p.id} className="flex items-center gap-3 border-b border-[var(--v2-linha)] py-2.5 last:border-0">
            <b className={`w-[22px] tabular-nums ${i === 0 && p.linhas > 0 ? "text-[var(--v2-verde)]" : "text-[var(--v2-fraco)]"}`}>{i + 1}º</b>
            <Avatar a={{ userId: p.id, nome: p.nome }} tamanho={28} />
            <div className="min-w-0 flex-1">
              <b className="block truncate font-semibold text-[var(--v2-tinta)]">{p.nome}{p.id === meId ? " (você)" : ""}</b>
              <small className="text-[var(--v2-mudo)]">{p.linhas} {p.linhas === 1 ? "linha" : "linhas"}{p.meta > 0 ? ` · ${Math.round((p.linhas / p.meta) * 100)}% da meta` : ""}</small>
            </div>
            {i === 0 && p.linhas > 0 && <Selo cor="g">líder</Selo>}
            {p.meta > 0 && p.linhas >= p.meta && <Selo cor="b">meta batida</Selo>}
          </div>
        ))}
      </Painel>
      <Painel titulo="Suas conquistas">
        <div className="mb-3 flex flex-wrap gap-2">
          {conquistas.map((c) => <Selo key={c.nome} cor={c.ok ? "g" : "n"}>{c.nome}{c.ok ? "" : " · bloqueada"}</Selo>)}
        </div>
        <div className="rounded-[12px] bg-[var(--v2-hover)] px-4 py-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--v2-fraco)]">Sequência atual</div>
          <div className="mt-1 text-[27px] font-semibold tabular-nums text-[var(--v2-tinta)]">{sequencia.atual} {sequencia.atual === 1 ? "dia" : "dias"}</div>
          <div className="text-xs text-[var(--v2-mudo)]">Recorde: {sequencia.recorde} {sequencia.recorde === 1 ? "dia" : "dias"} · dias úteis com linha concluída</div>
        </div>
      </Painel>
    </div>
  );
}
