// Dados das telas do LDR na V2: Ranking, Minhas metas e Meu rendimento. Só leitura.
// "Linha" = linha que passou a completa (ContactFill), a mesma régua das metas e da V1.
import { prisma } from "@/lib/prisma";
import { ensureContactFillTable } from "@/lib/contact-fill";
import { ensureMetaTable } from "@/lib/meta";
import { ensureAuditoriaTables } from "@/lib/auditoria";
import { OPERATOR_ROLES } from "@/lib/permissions";
import { startOfDay, startOfWeek, rotuloEstado, ESTADO_TODOS } from "@/lib/meta-progress";
import { buildMinhasMetas } from "@/lib/minhas-metas";
import { REQUIRED_FIELDS } from "@/lib/completude";
import { CONTACT_FIELD_KEYS } from "@/lib/contact-fields";
import { valorConta, soTracos, suspeitasEscrita } from "@/lib/valor-conta";
import { ufSigla } from "@/lib/uf";
import { cached } from "@/lib/mini-cache";
import { metasSoV2DaPessoa } from "@/lib/v2-metas";
import { serie, metaDiaria, sequencia, melhorFaixa, diasFortes, tempoPorLinha, fatiaDoTopo, chaveDia } from "@/lib/v2-ldr-calc";

type Fill = { porId: string; em: Date; contactId: string };
const DIA = 864e5;

async function fills(desde: Date, ate: Date, porId?: string): Promise<Fill[]> {
  await ensureContactFillTable();
  const r = await prisma.contactFill.findMany({
    where: { concluidoEm: { gte: desde, lt: ate }, ...(porId ? { preenchidoPorId: porId } : {}) },
    select: { preenchidoPorId: true, concluidoEm: true, contactId: true },
  });
  return r.map((x) => ({ porId: x.preenchidoPorId, em: x.concluidoEm, contactId: x.contactId }));
}
const operadores = () => cached("v2:ops", 60000, () => prisma.user.findMany({ where: { role: { in: OPERATOR_ROLES } }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } }));
const nomeDe = (u: { name: string | null; email: string }) => u.name || u.email.split("@")[0];
async function metasDeTodos() {
  await ensureMetaTable();
  return prisma.meta.findMany({ select: { userId: true, tipo: true, prazo: true, alvo: true, baseId: true, estado: true } });
}

// ---------- Ranking ----------
export async function dadosRanking(meId: string) {
  const agora = new Date(), hoje = startOfDay(agora);
  const [ops, metas, doDia, meusAno, totalMeus, pendentes] = await Promise.all([
    operadores(), metasDeTodos(), fills(hoje, new Date(agora.getTime() + 1)),
    fills(new Date(hoje.getTime() - 366 * DIA), new Date(agora.getTime() + 1), meId),
    prisma.contactFill.count({ where: { preenchidoPorId: meId } }),
    prisma.correction.count({ where: { status: "pending" } }),
  ]);
  const conta = new Map<string, number>();
  for (const f of doDia) conta.set(f.porId, (conta.get(f.porId) || 0) + 1);
  const ranking = ops.map((o) => ({ id: o.id, nome: nomeDe(o), linhas: conta.get(o.id) || 0, meta: metaDiaria(metas.filter((m) => m.userId === o.id)) }))
    .sort((a, b) => b.linhas - a.linhas || a.nome.localeCompare(b.nome, "pt-BR"));

  // Conquistas
  const minhaMeta = metaDiaria(metas.filter((m) => m.userId === meId));
  const semanaPassada = new Date(startOfWeek(agora).getTime() - 7 * DIA);
  const porDiaSemana = serie(meusAno.map((f) => f.em), semanaPassada, 5);
  const semanaPerfeita = minhaMeta > 0 && porDiaSemana.every((n) => n >= minhaMeta);
  const ultimos30 = meusAno.filter((f) => f.em.getTime() >= agora.getTime() - 30 * DIA).map((f) => f.contactId);
  let comTraco = 0;
  if (ultimos30.length) {
    const linhas = await prisma.contact.findMany({ where: { id: { in: ultimos30.slice(0, 3000) } }, select: Object.fromEntries(CONTACT_FIELD_KEYS.map((k) => [k, true])) as Record<string, true> });
    comTraco = linhas.filter((l) => CONTACT_FIELD_KEYS.some((k) => soTracos((l as Record<string, unknown>)[k] as string | null))).length;
  }
  const seq = sequencia(new Set(meusAno.map((f) => chaveDia(f.em))), agora);
  const conquistas = [
    { nome: "100 linhas", ok: totalMeus >= 100 },
    { nome: "500 linhas", ok: totalMeus >= 500 },
    { nome: "Semana perfeita", ok: semanaPerfeita },
    { nome: "Zero hífens", ok: ultimos30.length > 0 && comTraco === 0 },
    { nome: "Fila zerada", ok: pendentes === 0 },
  ];
  return { ranking, conquistas, sequencia: seq };
}

// ---------- Minhas metas ----------
export async function dadosMinhasMetas(meId: string) {
  const { ativas, refeitasHoje } = await buildMinhasMetas(meId);
  const grupos = (["diaria", "semanal", "mensal"] as const).map((prazo) => {
    const l = ativas.filter((a) => a.prazo === prazo);
    const feito = l.reduce((s, a) => s + a.feito, 0), alvo = l.reduce((s, a) => s + a.alvo, 0), esperado = l.reduce((s, a) => s + a.esperado, 0);
    return { prazo, titulo: prazo === "diaria" ? "Hoje" : prazo === "semanal" ? "Semana" : "Mês", feito, alvo, projecao: esperado > 0 ? Math.round((feito * alvo) / esperado) : feito, itens: l.map((a) => ({ rotulo: a.rotulo, feito: a.feito, alvo: a.alvo })) };
  }).filter((g) => g.itens.length > 0);
  // Metas que só a V2 calcula (equipe somando, até uma data, sem planilha): um painel cada.
  const agora = Date.now();
  for (const m of await metasSoV2DaPessoa(meId).catch(() => [])) {
    const ini = new Date(m.inicio).getTime(), fim = new Date(m.fim).getTime();
    const decorrido = Math.min(1, Math.max(0.01, (agora - ini) / (fim - ini)));
    const feito = m.para === "grupo" ? m.feito : m.membros.find((x) => x.id === meId)?.feito ?? 0;
    const titulo = `${m.nome}${m.periodo === "data" && m.ate ? ` · até ${m.ate.split("-").reverse().slice(0, 2).join("/")}` : ""}${m.para === "grupo" ? " · equipe" : ""}`;
    grupos.push({ prazo: `v2:${m.id}` as never, titulo, feito, alvo: m.qtd, projecao: Math.round(feito / decorrido), itens: [{ rotulo: m.onde, feito, alvo: m.qtd }] });
  }

  await ensureMetaTable();
  const metas = await prisma.meta.findMany({ where: { userId: meId, tipo: "preenchimento", baseId: { not: null } }, select: { baseId: true, estado: true } });
  const territorio: { rotulo: string; cidades: number }[] = [];
  for (const m of metas.slice(0, 12)) {
    const base = await prisma.base.findUnique({ where: { id: m.baseId! }, select: { name: true } });
    if (!base) continue;
    const linhas = await prisma.contact.findMany({ where: { baseId: m.baseId!, deletedAt: null, cidade: { not: null } }, select: { estado: true } });
    const rot = m.estado && m.estado !== ESTADO_TODOS ? `${rotuloEstado(m.estado)} · ${base.name}` : base.name;
    if (territorio.some((t) => t.rotulo === rot)) continue;
    const n = m.estado && m.estado !== ESTADO_TODOS ? linhas.filter((l) => ufSigla(l.estado) === m.estado).length : linhas.length;
    territorio.push({ rotulo: rot, cidades: n });
  }
  return { grupos, territorio, refeitasHoje };
}

// ---------- Meu rendimento ----------
export async function dadosRendimento(meId: string, de: Date, ate: Date) {
  const dias = Math.max(1, Math.round((ate.getTime() - de.getTime()) / DIA));
  const antesDe = new Date(de.getTime() - dias * DIA);
  await ensureAuditoriaTables();
  const [ops, metas, doPeriodo, anteriores, refeitas, correcoes, validacoes, minhas] = await Promise.all([
    operadores(), metasDeTodos(), fills(de, ate), fills(antesDe, de, meId),
    prisma.$queryRaw<{ paraPessoaId: string; n: bigint }[]>`SELECT "paraPessoaId", COUNT(DISTINCT "contactId") AS n FROM "CreditoLog" WHERE "motivo" LIKE 'linha voltou a ficar completa%' AND "em" >= ${de} AND "em" < ${ate} GROUP BY "paraPessoaId"`.catch(() => []),
    prisma.correction.groupBy({ by: ["resolvedById"], where: { status: "resolved", resolvedAt: { gte: de, lt: ate } }, _count: true }).catch(() => []),
    prisma.$queryRaw<{ porId: string; n: bigint }[]>`SELECT "porId", COUNT(*) AS n FROM "ContactValidacao" WHERE "em" >= ${de} AND "em" < ${ate} GROUP BY "porId"`.catch(() => []),
    buildMinhasMetas(meId, { marcarVistoAoAbrir: false }).catch(() => null),
  ]);
  const ids = new Set(ops.map((o) => o.id)); ids.add(meId);
  const meus = doPeriodo.filter((f) => f.porId === meId);
  const meta = metaDiaria(metas.filter((m) => m.userId === meId));
  const v = serie(meus.map((f) => f.em), de, dias);
  const totPor = new Map<string, Fill[]>();
  for (const f of doPeriodo) if (ids.has(f.porId)) totPor.set(f.porId, [...(totPor.get(f.porId) || []), f]);
  const outros = ops.filter((o) => o.id !== meId);
  const nEq = Math.max(1, ops.length);
  const eqSerie = serie(doPeriodo.filter((f) => ids.has(f.porId)).map((f) => f.em), de, dias).map((n) => Math.round((n / nEq) * 10) / 10);

  const tot = meus.length, totAnt = anteriores.length;
  const bat = meta > 0 ? v.filter((n) => n >= meta).length : 0;
  const batEq = meta > 0 ? ops.reduce((s, o) => s + serie((totPor.get(o.id) || []).map((f) => f.em), de, dias).filter((n) => n >= metaDiaria(metas.filter((m) => m.userId === o.id)) && n > 0).length, 0) / nEq : 0;

  // Qualidade: linhas concluídas sem escrita suspeita nos campos que contam.
  const qualidadeDe = async (lista: Fill[]) => {
    if (!lista.length) return null;
    const linhas = await prisma.contact.findMany({ where: { id: { in: lista.slice(0, 4000).map((f) => f.contactId) } }, select: Object.fromEntries(REQUIRED_FIELDS.map((k) => [k, true])) as Record<string, true> });
    if (!linhas.length) return null;
    const boas = linhas.filter((l) => !REQUIRED_FIELDS.some((k) => suspeitasEscrita((l as Record<string, unknown>)[k] as string | null).length)).length;
    return Math.round((boas / linhas.length) * 100);
  };
  const [qMinha, qEquipe] = await Promise.all([qualidadeDe(meus), qualidadeDe(doPeriodo.filter((f) => ids.has(f.porId)))]);

  const porPessoa = <T extends { n: bigint | number }>(rows: T[], chave: (r: T) => string | null) => {
    const m = new Map<string, number>();
    for (const r of rows) { const k = chave(r); if (k) m.set(k, Number(r.n)); }
    return { eu: m.get(meId) || 0, equipe: Math.round(([...m.entries()].filter(([k]) => ids.has(k)).reduce((s, [, n]) => s + n, 0) / nEq) * 10) / 10 };
  };
  const ref = porPessoa(refeitas as { paraPessoaId: string; n: bigint }[], (r) => r.paraPessoaId);
  const cor = porPessoa((correcoes as { resolvedById: string | null; _count: number }[]).map((c) => ({ ...c, n: c._count })), (r) => r.resolvedById);
  const val = porPessoa(validacoes as { porId: string; n: bigint }[], (r) => r.porId);

  // Campos que mais ficam vazios na carteira (linhas com cidade das bases e estados das metas).
  const minhasMetas = metas.filter((m) => m.userId === meId && m.tipo === "preenchimento" && m.baseId);
  const vazios: { campo: string; pct: number }[] = [];
  if (minhasMetas.length) {
    const linhas = (await prisma.contact.findMany({ where: { baseId: { in: [...new Set(minhasMetas.map((m) => m.baseId!))] }, deletedAt: null, cidade: { not: null } }, select: Object.fromEntries(["baseId", ...REQUIRED_FIELDS].map((k) => [k, true])) as Record<string, true>, take: 20000 }) as unknown as Record<string, string | null>[])
      .filter((l) => minhasMetas.some((m) => m.baseId === l.baseId && (!m.estado || m.estado === ESTADO_TODOS || ufSigla(l.estado) === m.estado)));
    if (linhas.length) for (const k of REQUIRED_FIELDS.filter((f) => f !== "cidade" && f !== "estado")) {
      vazios.push({ campo: k, pct: Math.round((linhas.filter((l) => !valorConta(l[k])).length / linhas.length) * 100) });
    }
    vazios.sort((a, b) => b.pct - a.pct);
  }

  const semanal = minhas?.ativas.filter((a) => a.prazo === "semanal" && a.tipo === "preenchimento") || [];
  const faltaSemana = semanal.length ? Math.max(0, semanal.reduce((s, a) => s + a.alvo - a.feito, 0)) : null;
  const tempoEu = tempoPorLinha(meus.map((f) => f.em));
  const temposEq = outros.map((o) => tempoPorLinha((totPor.get(o.id) || []).map((f) => f.em))).filter((x): x is number => x !== null).sort((a, b) => a - b);
  const melhorDia = v.slice(0, -1).reduce((m, n, i, arr) => (n > arr[m] ? i : m), 0);

  return {
    dias, meta, v, eq: eqSerie, tot, dif: totAnt > 0 ? Math.round(((tot - totAnt) / totAnt) * 100) : null,
    media: tot / dias, mediaEq: eqSerie.reduce((a, b) => a + b, 0) / dias, bat, batEq: Math.round(batEq),
    qualidade: qMinha, qualidadeEq: qEquipe, refeitas: ref, correcoes: cor, validacoes: val, vazios,
    faixa: melhorFaixa(meus.map((f) => f.em)), fortes: diasFortes(v.map((n, i) => ({ data: new Date(de.getTime() + i * DIA + DIA / 2), n }))),
    faltaSemana, recorde: v.length > 1 ? v[melhorDia] : v[0] || 0,
    tempo: tempoEu, tempoEq: temposEq.length ? temposEq[Math.floor(temposEq.length / 2)] : null,
    fatia: fatiaDoTopo(tot, ops.map((o) => (totPor.get(o.id) || []).length)),
  };
}
