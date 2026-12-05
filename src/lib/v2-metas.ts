// Metas da V2 (como na maquete): cada meta tem nome, o que conta, quantidade e período (dia, semana,
// mês ou até uma data), para quem (cada pessoa, equipe somando, pessoas marcadas) e onde vale.
// Guardadas na tabela MetaV2 (criada sob demanda). As que a V1 entende (cada pessoa ou marcadas,
// por dia/semana/mês, numa planilha ou campanha) também viram metas normais por pessoa (tabela
// Meta, marcadas com "grupoId"), e a V1 continua mostrando tudo como antes.
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { ensureMetaTable } from "@/lib/meta";
import { ensureContactFillTable } from "@/lib/contact-fill";
import { carregarValidacoes } from "@/lib/validacoes-carga";
import { normCampanha } from "@/lib/campanhas";
import { periodStart, periodEnd, startOfDay, ESTADO_TODOS } from "@/lib/meta-progress";
import { regiaoDoNomeDaBase, tipoOrgao } from "@/lib/completude";
import { OPERATOR_ROLES } from "@/lib/permissions";
import { ufSigla } from "@/lib/uf";
import { invalidarCache } from "@/lib/mini-cache";

export type Conta = "linhas" | "correcoes" | "validacoes" | "creditos";
export type Periodo = "dia" | "semana" | "mes" | "data";
export type Para = "todos" | "grupo" | "marcadas";
export type MetaV2 = {
  id: string; nome: string; conta: Conta; qtd: number; periodo: Periodo; ate: string | null; para: Para; pessoas: string[];
  baseId: string | null; estado: string | null; campanha: string | null; criadoEm: string; legado: boolean;
};
export type MetaComProgresso = MetaV2 & { onde: string; feito: number; alvo: number; media: number; membros: { id: string; nome: string; feito: number }[]; inicio: string; fim: string };

export const CONTAS: Conta[] = ["linhas", "correcoes", "validacoes", "creditos"];
export const PERIODOS: Periodo[] = ["dia", "semana", "mes", "data"];
const PRAZO_V1: Record<string, string> = { dia: "diaria", semana: "semanal", mes: "mensal" };
const PERIODO_DE_V1: Record<string, Periodo> = { diaria: "dia", semanal: "semana", mensal: "mes" };
const TIPO_V1: Record<string, string> = { linhas: "preenchimento", validacoes: "validacao", correcoes: "correcao" };
const CONTA_DE_V1: Record<string, Conta> = { preenchimento: "linhas", validacao: "validacoes", correcao: "correcoes" };
const DIA = 864e5;

let ensuring: Promise<void> | null = null;
export function ensureMetasV2(): Promise<void> {
  ensuring ??= (async () => {
    await ensureMetaTable();
    await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "MetaV2" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL, "conta" TEXT NOT NULL, "qtd" INTEGER NOT NULL, "periodo" TEXT NOT NULL, "ate" TEXT, "para" TEXT NOT NULL, "pessoas" TEXT NOT NULL DEFAULT '[]', "baseId" TEXT, "estado" TEXT, "campanha" TEXT, "criadoPorId" TEXT, "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "Meta" ADD COLUMN IF NOT EXISTS "grupoId" TEXT;`);
  })().catch((e) => { ensuring = null; throw e; });
  return ensuring;
}

// A meta também vira meta normal (V1) por pessoa?
export const viraMetaV1 = (m: Pick<MetaV2, "periodo" | "para" | "conta" | "baseId" | "campanha">) =>
  m.periodo !== "data" && m.para !== "grupo" && ((m.conta === "linhas" || m.conta === "validacoes") ? !!m.baseId : m.conta === "correcoes" ? !!m.campanha : false);

// Janela do período atual da meta: dia/semana/mês como a V1; "até uma data" vai da criação até o fim do dia final.
export function janela(m: Pick<MetaV2, "periodo" | "ate" | "criadoEm">, agora: Date): { inicio: Date; fim: Date } {
  if (m.periodo === "data" && m.ate) {
    const [a, mm, d] = m.ate.split("-").map(Number);
    return { inicio: startOfDay(new Date(m.criadoEm)), fim: new Date(new Date(a, mm - 1, d).getTime() + DIA) };
  }
  const p = PRAZO_V1[m.periodo] || "semanal";
  return { inicio: periodStart(p, agora), fim: periodEnd(p, agora) };
}

type Linha = { id: string; nome: string; conta: string; qtd: number; periodo: string; ate: string | null; para: string; pessoas: string; baseId: string | null; estado: string | null; campanha: string | null; criadoEm: Date };
export async function listarMetasV2(): Promise<MetaV2[]> {
  await ensureMetasV2();
  const [novas, antigas] = await Promise.all([
    prisma.$queryRaw<Linha[]>`SELECT "id","nome","conta","qtd","periodo","ate","para","pessoas","baseId","estado","campanha","criadoEm" FROM "MetaV2" ORDER BY "criadoEm" DESC`,
    prisma.$queryRaw<{ id: string; userId: string; tipo: string; baseId: string | null; estado: string | null; campanha: string | null; prazo: string; alvo: number; criadoEm: Date }[]>`SELECT "id","userId","tipo","baseId","estado","campanha","prazo","alvo","criadoEm" FROM "Meta" WHERE "grupoId" IS NULL`,
  ]);
  const nomes = new Map((await prisma.user.findMany({ where: { id: { in: [...new Set(antigas.map((a) => a.userId))] } }, select: { id: true, name: true, email: true } })).map((u) => [u.id, u.name || u.email]));
  return [
    ...novas.map((n) => ({ id: n.id, nome: n.nome, conta: n.conta as Conta, qtd: n.qtd, periodo: n.periodo as Periodo, ate: n.ate, para: n.para as Para, pessoas: JSON.parse(n.pessoas || "[]"), baseId: n.baseId, estado: n.estado, campanha: n.campanha, criadoEm: n.criadoEm.toISOString(), legado: false })),
    // Metas antigas (feitas na V1, uma por pessoa): aparecem como meta de pessoa marcada.
    ...antigas.map((a) => ({ id: `v1:${a.id}`, nome: `Meta de ${nomes.get(a.userId) || "pessoa"}`, conta: CONTA_DE_V1[a.tipo] || "linhas", qtd: a.alvo, periodo: PERIODO_DE_V1[a.prazo] || "semana", ate: null, para: "marcadas" as Para, pessoas: [a.userId], baseId: a.baseId, estado: a.estado && a.estado !== ESTADO_TODOS ? a.estado : null, campanha: a.campanha, criadoEm: a.criadoEm.toISOString(), legado: true })),
  ];
}

// Progresso de cada meta no período atual, contando direto dos registros (linhas completadas,
// correções resolvidas, validações), filtrados por pessoa, planilha, estado e campanha.
export async function comProgresso(metas: MetaV2[], agora = new Date()): Promise<MetaComProgresso[]> {
  if (!metas.length) return [];
  await ensureContactFillTable();
  const jan = new Map(metas.map((m) => [m.id, janela(m, agora)]));
  const desde = new Date(Math.min(...[...jan.values()].map((j) => j.inicio.getTime())));
  const [ops, bases, fillRows, corr, vals] = await Promise.all([
    prisma.user.findMany({ where: { role: { in: OPERATOR_ROLES } }, select: { id: true, name: true, email: true } }),
    prisma.base.findMany({ select: { id: true, name: true } }),
    metas.some((m) => m.conta === "linhas") ? prisma.contactFill.findMany({ where: { concluidoEm: { gte: desde } }, select: { contactId: true, preenchidoPorId: true, concluidoEm: true } }) : [],
    metas.some((m) => m.conta === "correcoes") ? prisma.correction.findMany({ where: { status: "resolved", resolvedAt: { gte: desde } }, select: { resolvedById: true, resolvedAt: true, contact: { select: { campanha: true } } } }) : [],
    metas.some((m) => m.conta === "validacoes") ? carregarValidacoes(desde) : [],
  ]);
  const contatos = fillRows.length ? new Map((await prisma.contact.findMany({ where: { id: { in: [...new Set(fillRows.map((f) => f.contactId))] } }, select: { id: true, baseId: true, estado: true } })).map((c) => [c.id, c])) : new Map<string, { baseId: string; estado: string | null }>();
  const nomeU = new Map(ops.map((o) => [o.id, o.name || o.email]));
  const faltando = metas.flatMap((m) => m.pessoas).filter((id) => !nomeU.has(id));
  if (faltando.length) for (const u of await prisma.user.findMany({ where: { id: { in: faltando } }, select: { id: true, name: true, email: true } })) nomeU.set(u.id, u.name || u.email);
  const nomeB = new Map(bases.map((b) => [b.id, b.name]));

  return metas.map((m) => {
    const { inicio, fim } = jan.get(m.id)!;
    const ids = m.para === "marcadas" ? m.pessoas : ops.map((o) => o.id);
    const dentro = (d: Date | null) => !!d && d >= inicio && d < fim;
    const lugar = (baseId: string, estado: string | null) => (!m.baseId || baseId === m.baseId) && (!m.estado || ufSigla(estado) === m.estado);
    const conta = new Map<string, number>();
    const soma = (id: string | null) => { if (id && ids.includes(id)) conta.set(id, (conta.get(id) || 0) + 1); };
    if (m.conta === "linhas") for (const f of fillRows) { const c = contatos.get(f.contactId); if (c && dentro(f.concluidoEm) && lugar(c.baseId, c.estado)) soma(f.preenchidoPorId); }
    if (m.conta === "correcoes") for (const c of corr) if (dentro(c.resolvedAt) && (!m.campanha || normCampanha(c.contact.campanha) === normCampanha(m.campanha))) soma(c.resolvedById);
    if (m.conta === "validacoes") for (const v of vals) if (dentro(v.concluidoEm) && lugar(v.baseId, v.estado)) soma(v.porId ?? null);
    const membros = ids.map((id) => ({ id, nome: nomeU.get(id) || "Pessoa removida", feito: conta.get(id) || 0 }));
    const feito = membros.reduce((s, x) => s + x.feito, 0);
    const alvo = m.para === "grupo" ? m.qtd : m.qtd * Math.max(1, membros.length);
    const onde = m.conta === "correcoes" ? (m.campanha ? `Campanha ${m.campanha}` : "Todas as campanhas") : m.baseId ? `${tipoOrgao(nomeB.get(m.baseId) || "")} · ${regiaoDoNomeDaBase(nomeB.get(m.baseId) || "") || nomeB.get(m.baseId) || "planilha"}${m.estado ? ` · ${m.estado}` : ""}` : m.estado ? `Todas as planilhas · ${m.estado}` : "Todas as planilhas";
    return { ...m, onde, feito, alvo, media: membros.length ? Math.round((feito / membros.length) * 10) / 10 : 0, membros, inicio: inicio.toISOString(), fim: fim.toISOString() };
  });
}

export type EntradaMeta = { nome: string; conta: Conta; qtd: number; periodo: Periodo; ate: string | null; para: Para; pessoas: string[]; baseId: string | null; estado: string | null; campanha: string | null };
export function validarEntrada(b: Record<string, unknown>): { ok: true; e: EntradaMeta } | { ok: false; erro: string } {
  const nome = String(b.nome || "").trim().slice(0, 80);
  const conta = String(b.conta) as Conta, periodo = String(b.periodo) as Periodo, para = String(b.para) as Para;
  const qtd = Math.round(Number(b.qtd));
  if (!nome) return { ok: false, erro: "Dê um nome à meta." };
  if (!["linhas", "correcoes", "validacoes"].includes(conta)) return { ok: false, erro: conta === "creditos" ? "Créditos aprovados ainda não pode ser meta: a revisão de créditos ainda não registra o aceite." : "Escolha o que conta." };
  if (!(qtd >= 1 && qtd <= 100000)) return { ok: false, erro: "A quantidade precisa ser maior que zero." };
  if (!PERIODOS.includes(periodo)) return { ok: false, erro: "Escolha o período." };
  const ate = periodo === "data" ? String(b.ate || "") : null;
  if (periodo === "data" && !/^\d{4}-\d{2}-\d{2}$/.test(ate || "")) return { ok: false, erro: "Escolha a data final." };
  if (!["todos", "grupo", "marcadas"].includes(para)) return { ok: false, erro: "Escolha para quem." };
  const pessoas = para === "marcadas" && Array.isArray(b.pessoas) ? [...new Set(b.pessoas.map(String))].slice(0, 100) : [];
  if (para === "marcadas" && !pessoas.length) return { ok: false, erro: "Marque pelo menos uma pessoa." };
  const estado = b.estado ? ufSigla(String(b.estado)) || null : null;
  return { ok: true, e: { nome, conta, qtd, periodo, ate, para, pessoas, baseId: b.baseId ? String(b.baseId) : null, estado: conta === "correcoes" ? null : estado, campanha: conta === "correcoes" && b.campanha ? String(b.campanha).trim().slice(0, 120) : null } };
}

// Cria ou atualiza a meta (id de meta antiga "v1:…" vira meta nova) e refaz as metas por pessoa da V1.
export async function salvarMetaV2(e: EntradaMeta, porId: string, id?: string): Promise<{ id: string; afetados: string[] }> {
  await ensureMetasV2();
  const afetados = new Set<string>();
  if (id?.startsWith("v1:")) {
    const antiga = await prisma.meta.findUnique({ where: { id: id.slice(3) }, select: { userId: true } });
    if (antiga) afetados.add(antiga.userId);
    await prisma.meta.deleteMany({ where: { id: id.slice(3) } });
    id = undefined;
  }
  const novoId = id || "mt_" + randomBytes(9).toString("base64url");
  if (id) {
    for (const r of await prisma.$queryRaw<{ userId: string }[]>`SELECT "userId" FROM "Meta" WHERE "grupoId" = ${id}`) afetados.add(r.userId);
    await prisma.$executeRaw`UPDATE "MetaV2" SET "nome"=${e.nome}, "conta"=${e.conta}, "qtd"=${e.qtd}, "periodo"=${e.periodo}, "ate"=${e.ate}, "para"=${e.para}, "pessoas"=${JSON.stringify(e.pessoas)}, "baseId"=${e.baseId}, "estado"=${e.estado}, "campanha"=${e.campanha} WHERE "id" = ${id}`;
    await prisma.$executeRaw`DELETE FROM "Meta" WHERE "grupoId" = ${id}`;
  } else {
    await prisma.$executeRaw`INSERT INTO "MetaV2" ("id","nome","conta","qtd","periodo","ate","para","pessoas","baseId","estado","campanha","criadoPorId") VALUES (${novoId}, ${e.nome}, ${e.conta}, ${e.qtd}, ${e.periodo}, ${e.ate}, ${e.para}, ${JSON.stringify(e.pessoas)}, ${e.baseId}, ${e.estado}, ${e.campanha}, ${porId})`;
  }
  const membros = e.para === "marcadas" ? e.pessoas : (await prisma.user.findMany({ where: { role: { in: OPERATOR_ROLES } }, select: { id: true } })).map((u) => u.id);
  membros.forEach((m) => afetados.add(m));
  if (viraMetaV1(e)) {
    const base = e.baseId ? await prisma.base.findUnique({ where: { id: e.baseId }, select: { name: true } }) : null;
    const regiao = base ? regiaoDoNomeDaBase(base.name) || null : null;
    for (const userId of membros) {
      await prisma.$executeRaw`INSERT INTO "Meta" ("id","userId","tipo","baseId","regiao","estado","campanha","prazo","alvo","grupoId") VALUES (${"mv_" + randomBytes(9).toString("base64url")}, ${userId}, ${TIPO_V1[e.conta]}, ${e.baseId}, ${regiao}, ${e.conta === "correcoes" ? null : e.estado || ESTADO_TODOS}, ${e.campanha}, ${PRAZO_V1[e.periodo]}, ${e.qtd}, ${novoId})`;
    }
  }
  invalidarCache("v2:faixa"); invalidarCache("v2:prazos-metas");
  return { id: novoId, afetados: [...afetados] };
}

export async function apagarMetaV2(id: string): Promise<string[]> {
  await ensureMetasV2();
  if (id.startsWith("v1:")) {
    const m = await prisma.meta.findUnique({ where: { id: id.slice(3) }, select: { userId: true } });
    await prisma.meta.deleteMany({ where: { id: id.slice(3) } });
    return m ? [m.userId] : [];
  }
  const afetados = (await prisma.$queryRaw<{ userId: string }[]>`SELECT "userId" FROM "Meta" WHERE "grupoId" = ${id}`).map((r) => r.userId);
  await prisma.$executeRaw`DELETE FROM "Meta" WHERE "grupoId" = ${id}`;
  await prisma.$executeRaw`DELETE FROM "MetaV2" WHERE "id" = ${id}`;
  invalidarCache("v2:faixa"); invalidarCache("v2:prazos-metas");
  return afetados;
}

// Metas que só a V2 calcula (equipe somando, até uma data, sem planilha) e valem para a pessoa:
// aparecem em Minhas metas e em Prazos.
export async function metasSoV2DaPessoa(userId: string): Promise<MetaComProgresso[]> {
  const todas = (await listarMetasV2()).filter((m) => !m.legado && !viraMetaV1(m) && (m.para !== "marcadas" || m.pessoas.includes(userId)));
  const ops = todas.some((m) => m.para !== "marcadas") ? new Set((await prisma.user.findMany({ where: { role: { in: OPERATOR_ROLES } }, select: { id: true } })).map((u) => u.id)) : new Set<string>();
  return comProgresso(todas.filter((m) => m.para === "marcadas" || ops.has(userId)));
}
