// Relatórios (V2, admin): visão geral e ranking da equipe num período, filtrando por órgão e pessoa.
// Linha = linha que passou a completa (ContactFill). Qualidade = linhas sem escrita suspeita.
import { prisma } from "@/lib/prisma";
import { ensureContactFillTable } from "@/lib/contact-fill";
import { ensureMetaTable } from "@/lib/meta";
import { ensureAuditoriaTables } from "@/lib/auditoria";
import { OPERATOR_ROLES } from "@/lib/permissions";
import { REQUIRED_FIELDS, tipoOrgao } from "@/lib/completude";
import { suspeitasEscrita } from "@/lib/valor-conta";
import { serie, metaDiaria, tempoPorLinha } from "@/lib/v2-ldr-calc";

const DIA = 864e5;
export type FiltroRel = { de: Date; ate: Date; orgao: string | null; pessoa: string | null };

export async function dadosRelatorio(f: FiltroRel) {
  await Promise.all([ensureContactFillTable(), ensureMetaTable(), ensureAuditoriaTables()]);
  const dias = Math.max(1, Math.round((f.ate.getTime() - f.de.getTime()) / DIA));
  const antes = new Date(f.de.getTime() - dias * DIA);
  const [ops, metas, bases, fills, refeitas] = await Promise.all([
    prisma.user.findMany({ where: { role: { in: OPERATOR_ROLES } }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } }),
    prisma.meta.findMany({ select: { userId: true, tipo: true, prazo: true, alvo: true } }),
    prisma.base.findMany({ select: { id: true, name: true } }),
    prisma.contactFill.findMany({ where: { concluidoEm: { gte: antes, lt: f.ate } }, select: { contactId: true, preenchidoPorId: true, concluidoEm: true } }),
    prisma.$queryRaw<{ paraPessoaId: string; n: bigint }[]>`SELECT "paraPessoaId", COUNT(DISTINCT "contactId") AS n FROM "CreditoLog" WHERE "motivo" LIKE 'linha voltou a ficar completa%' AND "em" >= ${f.de} AND "em" < ${f.ate} GROUP BY "paraPessoaId"`.catch(() => [] as { paraPessoaId: string; n: bigint }[]),
  ]);
  const orgaos = [...new Set(bases.map((b) => tipoOrgao(b.name)))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const orgaoDaBase = new Map(bases.map((b) => [b.id, tipoOrgao(b.name)]));
  const linhas = fills.length ? await prisma.contact.findMany({ where: { id: { in: [...new Set(fills.map((x) => x.contactId))].slice(0, 20000) } }, select: Object.fromEntries(["id", "baseId", ...REQUIRED_FIELDS].map((k) => [k, true])) as Record<string, true> }) as unknown as Record<string, string | null>[] : [];
  const info = new Map(linhas.map((l) => [l.id!, { orgao: orgaoDaBase.get(l.baseId!) || "", boa: !REQUIRED_FIELDS.some((k) => suspeitasEscrita(l[k]).length) }]));
  const ids = new Set(ops.map((o) => o.id));
  const vale = (x: { contactId: string; preenchidoPorId: string }) => ids.has(x.preenchidoPorId) && (!f.pessoa || x.preenchidoPorId === f.pessoa) && (!f.orgao || info.get(x.contactId)?.orgao === f.orgao);
  const noPeriodo = fills.filter((x) => x.concluidoEm >= f.de && vale(x)), anterior = fills.filter((x) => x.concluidoEm < f.de && vale(x));
  const ref = new Map(refeitas.map((r) => [r.paraPessoaId, Number(r.n)]));
  const qual = (l: typeof noPeriodo) => { const c = l.filter((x) => info.has(x.contactId)); return c.length ? Math.round((c.filter((x) => info.get(x.contactId)!.boa).length / c.length) * 100) : null; };
  const uteis = Array.from({ length: dias }, (_, i) => new Date(f.de.getTime() + i * DIA)).filter((d) => d.getDay() !== 0 && d.getDay() !== 6).length;

  const ranking = ops.filter((o) => !f.pessoa || o.id === f.pessoa).map((o) => {
    const meus = noPeriodo.filter((x) => x.preenchidoPorId === o.id), antes_ = anterior.filter((x) => x.preenchidoPorId === o.id);
    const meta = metaDiaria(metas.filter((m) => m.userId === o.id)) * uteis;
    return {
      id: o.id, nome: o.name || o.email, linhas: meus.length, meta, pct: meta ? Math.round((meus.length / meta) * 100) : null,
      qualidade: qual(meus), refeitas: ref.get(o.id) || 0, tempo: tempoPorLinha(meus.map((x) => x.concluidoEm)),
      tendencia: antes_.length ? Math.round(((meus.length - antes_.length) / antes_.length) * 100) : null,
    };
  }).sort((a, b) => b.linhas - a.linhas || a.nome.localeCompare(b.nome, "pt-BR"));
  const tempos = ranking.map((r) => r.tempo).filter((x): x is number => x !== null).sort((a, b) => a - b);
  const refeitasTot = ranking.reduce((s, r) => s + r.refeitas, 0);

  return {
    orgaos, pessoas: ops.map((o) => ({ id: o.id, nome: o.name || o.email })), dias,
    total: noPeriodo.length, dif: anterior.length ? Math.round(((noPeriodo.length - anterior.length) / anterior.length) * 100) : null,
    qualidade: qual(noPeriodo), refeitas: refeitasTot, pctRefeitas: noPeriodo.length ? Math.round((refeitasTot / noPeriodo.length) * 1000) / 10 : 0,
    tempo: tempos.length ? tempos[Math.floor(tempos.length / 2)] : null,
    serie: serie(noPeriodo.map((x) => x.concluidoEm), f.de, dias), ranking,
  };
}
