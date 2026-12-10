// Painel da equipe (V2, admin): produção de hoje por pessoa, ritmo, última atividade, área da vez,
// prazos próximos, alertas que pedem decisão e o mapa do progresso por estado. Só leitura.
import { prisma } from "@/lib/prisma";
import { ensureContactFillTable } from "@/lib/contact-fill";
import { ensureMetaTable } from "@/lib/meta";
import { ensureAuditoriaTables, creditosSuspeitos } from "@/lib/auditoria";
import { OPERATOR_ROLES } from "@/lib/permissions";
import { startOfDay } from "@/lib/meta-progress";
import { REQUIRED_FIELDS } from "@/lib/completude";
import { valorConta } from "@/lib/valor-conta";
import { ufSiglaEstrita } from "@/lib/uf";
import { cachedSWR } from "@/lib/mini-cache";
import { areasComPct } from "@/lib/v2-areas";
import { listarPrazos } from "@/lib/v2-prazos";
import { metaDiaria, fracaoDoDia, ritmo } from "@/lib/v2-ldr-calc";

const nomeDe = (u: { name: string | null; email: string }) => u.name || u.email.split("@")[0];

// % de linhas completas por UF (todas as planilhas). Pesado: cache de 2 minutos.
export function progressoPorUf() {
  return cachedSWR("v2:mapa-uf", 120000, 900000, async () => {
    const linhas = await prisma.contact.findMany({ where: { deletedAt: null, cidade: { not: null } }, select: Object.fromEntries(REQUIRED_FIELDS.map((k) => [k, true])) as Record<string, true> }) as unknown as Record<string, string | null>[];
    const m = new Map<string, { linhas: number; completas: number }>();
    for (const l of linhas) {
      const uf = ufSiglaEstrita(l.estado);
      if (!uf || !valorConta(l.cidade)) continue;
      const x = m.get(uf) || { linhas: 0, completas: 0 };
      x.linhas++;
      if (REQUIRED_FIELDS.every((k) => valorConta(l[k]))) x.completas++;
      m.set(uf, x);
    }
    return Object.fromEntries([...m].map(([uf, x]) => [uf, { ...x, pct: Math.round((x.completas / x.linhas) * 100) }]));
  });
}

export async function dadosPainel(me: { id: string; nome: string }) {
  const agora = new Date(), hoje = startOfDay(agora), fracao = fracaoDoDia(agora);
  await Promise.all([ensureContactFillTable(), ensureMetaTable(), ensureAuditoriaTables()]);
  const [ops, metas, doDia, atividade, tracos, pendentes, suspeitos, areas, prazos, mapa] = await Promise.all([
    prisma.user.findMany({ where: { role: { in: OPERATOR_ROLES } }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } }),
    prisma.meta.findMany({ select: { userId: true, tipo: true, prazo: true, alvo: true } }),
    prisma.contactFill.groupBy({ by: ["preenchidoPorId"], where: { concluidoEm: { gte: hoje } }, _count: true }),
    prisma.$queryRaw<{ porId: string; em: Date }[]>`SELECT "porId", MAX("em") AS em FROM "CelulaLog" WHERE "em" >= ${new Date(agora.getTime() - 7 * 864e5)} AND "porId" IS NOT NULL GROUP BY "porId"`,
    prisma.$queryRaw<{ porId: string; n: bigint }[]>`SELECT "porId", COUNT(*) AS n FROM "CelulaLog" WHERE "em" >= ${hoje} AND "para" ~ '^[[:space:]]*[-‐-―−][-‐-―−[:space:]]*$' AND "porId" IS NOT NULL GROUP BY "porId"`,
    prisma.correction.count({ where: { status: "pending" } }),
    creditosSuspeitos().catch(() => []),
    areasComPct().catch(() => ({ areas: [] as Awaited<ReturnType<typeof areasComPct>>["areas"] })),
    listarPrazos(me, true).catch(() => []),
    progressoPorUf().catch(() => ({} as Record<string, { linhas: number; completas: number; pct: number }>)),
  ]);
  const hojePor = new Map(doDia.map((d) => [d.preenchidoPorId, d._count]));
  const ultima = new Map(atividade.map((a) => [a.porId, new Date(a.em)]));
  const equipe = ops.map((o) => {
    const feito = hojePor.get(o.id) || 0, meta = metaDiaria(metas.filter((m) => m.userId === o.id));
    return { id: o.id, nome: nomeDe(o), feito, meta, projecao: Math.round(feito / fracao), ultima: ultima.get(o.id)?.toISOString() ?? null, ritmo: ritmo(feito, meta, fracao) };
  });
  const tot = equipe.reduce((s, p) => s + p.feito, 0), meta = equipe.reduce((s, p) => s + p.meta, 0);
  const ativos = equipe.filter((p) => p.ultima && agora.getTime() - new Date(p.ultima).getTime() <= 30 * 60000).length;

  const nome = new Map(ops.map((o) => [o.id, nomeDe(o)]));
  const alertas: { cor: "r" | "a" | "n"; titulo: string; detalhe: string; link: string; acao: string }[] = [];
  for (const t of tracos.filter((t) => Number(t.n) >= 20)) alertas.push({ cor: "r", titulo: `Hífens em massa em “${nome.get(t.porId) || "alguém"}”`, detalhe: `${Number(t.n)} células só com traço hoje · revisar crédito`, link: "/v2/creditos", acao: "Revisar" });
  for (const s of suspeitos) alertas.push({ cor: "r", titulo: `Créditos fora do normal: ${s.nome}`, detalhe: `${s.total24h} linhas em 24 h · pico de ${s.picoHora} numa hora`, link: "/v2/creditos", acao: "Revisar" });
  if (pendentes > 0) alertas.push({ cor: "a", titulo: `${pendentes} ${pendentes === 1 ? "correção" : "correções"} na fila`, detalhe: "Telefones marcados como errados esperando novo número", link: "/v2/correcoes", acao: "Abrir fila" });

  const proximos = prazos.filter((p) => { if (p.ok) return false; const [a, m, d] = p.ate.split("-").map(Number); return (new Date(a, m - 1, d).getTime() - hoje.getTime()) / 864e5 <= 2; }).sort((a, b) => a.ate.localeCompare(b.ate)).slice(0, 6);
  const vez = areas.areas.find((a) => a.situacao === "vez"), prox = areas.areas.find((a) => a.situacao === "fila");
  return { equipe, tot, meta, projecao: Math.round(tot / fracao), ativos, vez: vez ? { nome: vez.nome, pct: vez.pct, metaPct: vez.metaPct, proxima: prox?.nome ?? null } : null, alertas, prazos: proximos, mapa };
}
