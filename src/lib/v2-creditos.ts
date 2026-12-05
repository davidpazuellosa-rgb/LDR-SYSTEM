// Revisão de créditos (V2, admin): casos montados dos sinais dos últimos 7 dias, por pessoa e dia:
//  - ritmo: linhas demais numa hora ou num dia (mesma régua de creditosSuspeitos);
//  - hifens: muitas células só com traço;
//  - grafia: muitas linhas concluídas com escrita suspeita.
// Decisão (manter, remover, reatribuir) fica na tabela CasoCredito com o que mudou, para "Desfazer".
import { prisma } from "@/lib/prisma";
import { ensureContactFillTable } from "@/lib/contact-fill";
import { ensureAuditoriaTables, registrarCredito, LIMITE_POR_HORA, LIMITE_POR_DIA } from "@/lib/auditoria";
import { REQUIRED_FIELDS } from "@/lib/completude";
import { suspeitasEscrita, soTracos } from "@/lib/valor-conta";
import { chaveDia } from "@/lib/v2-ldr-calc";

export type Sinal = "ritmo" | "hifens" | "grafia";
export type Situacao = "pend" | "mantido" | "removido" | "reatribuido";
export type Caso = { id: string; pessoaId: string; pessoa: string; sinal: Sinal; detalhe: string; linhas: number; dia: string; risco: 1 | 2 | 3; situacao: Situacao; contactIds: string[] };
type Backup = { contactId: string; pessoaId: string; concluidoEm: string }[];

let ensuring: Promise<void> | null = null;
function ensureCasos(): Promise<void> {
  ensuring ??= (async () => {
    await Promise.all([ensureContactFillTable(), ensureAuditoriaTables()]);
    await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "CasoCredito" ("id" TEXT PRIMARY KEY, "situacao" TEXT NOT NULL, "paraId" TEXT, "backup" TEXT NOT NULL DEFAULT '[]', "porId" TEXT, "em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);`);
  })().catch((e) => { ensuring = null; throw e; });
  return ensuring;
}

export async function listarCasos(): Promise<Caso[]> {
  await ensureCasos();
  const desde = new Date(Date.now() - 7 * 864e5);
  const [fills, tracos, decisoes, users] = await Promise.all([
    prisma.contactFill.findMany({ where: { concluidoEm: { gte: desde } }, select: { contactId: true, preenchidoPorId: true, concluidoEm: true } }),
    prisma.$queryRaw<{ contactId: string; porId: string; em: Date; para: string }[]>`SELECT "contactId","porId","em","para" FROM "CelulaLog" WHERE "em" >= ${desde} AND "porId" IS NOT NULL AND "para" ~ '^[[:space:]]*[-‐-―−][-‐-―−[:space:]]*$'`,
    prisma.$queryRaw<{ id: string; situacao: string; backup: string }[]>`SELECT "id","situacao","backup" FROM "CasoCredito"`,
    prisma.user.findMany({ select: { id: true, name: true, email: true } }),
  ]);
  const nome = new Map(users.map((u) => [u.id, u.name || u.email]));
  const dec = new Map(decisoes.map((d) => [d.id, d]));
  const casos: Caso[] = [];
  const novo = (sinal: Sinal, pessoaId: string, dia: string, risco: 1 | 2 | 3, detalhe: string, ids: string[]) => {
    const id = `${sinal}|${pessoaId}|${dia}`, d = dec.get(id);
    // Decidido: as linhas são as que a decisão mexeu (o crédito pode já não estar com a pessoa).
    const contactIds = d ? (JSON.parse(d.backup || "[]") as Backup).map((b) => b.contactId) : ids;
    if (!d && !ids.length) return;
    casos.push({ id, pessoaId, pessoa: nome.get(pessoaId) || "Pessoa removida", sinal, detalhe, linhas: d ? Math.max(contactIds.length, ids.length) : ids.length, dia, risco, situacao: (d?.situacao as Situacao) || "pend", contactIds: contactIds.length ? contactIds : ids });
  };

  // Ritmo: por pessoa e dia, com o pico numa hora.
  const porDia = new Map<string, { ids: string[]; horas: Map<number, number> }>();
  for (const f of fills) {
    const k = `${f.preenchidoPorId}|${chaveDia(f.concluidoEm)}`, x = porDia.get(k) || { ids: [] as string[], horas: new Map<number, number>() };
    x.ids.push(f.contactId); x.horas.set(f.concluidoEm.getHours(), (x.horas.get(f.concluidoEm.getHours()) || 0) + 1);
    porDia.set(k, x);
  }
  for (const [k, x] of porDia) {
    const pico = Math.max(...x.horas.values());
    if (pico >= LIMITE_POR_HORA || x.ids.length >= LIMITE_POR_DIA) { const [p, d] = k.split("|"); novo("ritmo", p, d, pico >= LIMITE_POR_HORA ? 3 : 2, `${x.ids.length} linhas no dia · pico de ${pico} numa hora`, x.ids); }
  }
  // Hífens em massa: 20+ células só com traço no dia; o caso traz as linhas com crédito da pessoa.
  const credito = new Map(fills.map((f) => [f.contactId, f.preenchidoPorId]));
  const hif = new Map<string, { n: number; ids: Set<string> }>();
  for (const t of tracos) {
    if (!soTracos(t.para)) continue;
    const k = `${t.porId}|${chaveDia(new Date(t.em))}`, x = hif.get(k) || { n: 0, ids: new Set() };
    x.n++; if (credito.get(t.contactId) === t.porId) x.ids.add(t.contactId);
    hif.set(k, x);
  }
  for (const [k, x] of hif) if (x.n >= 20) { const [p, d] = k.split("|"); novo("hifens", p, d, 3, `${x.n} células só com traço`, [...x.ids]); }
  // Escrita suspeita: 10+ linhas concluídas no dia com algum campo suspeito.
  if (fills.length) {
    const linhas = await prisma.contact.findMany({ where: { id: { in: fills.map((f) => f.contactId).slice(0, 8000) } }, select: Object.fromEntries(["id", ...REQUIRED_FIELDS].map((k) => [k, true])) as Record<string, true> }) as unknown as Record<string, string | null>[];
    const ruim = new Set(linhas.filter((l) => REQUIRED_FIELDS.some((k) => suspeitasEscrita(l[k]).length)).map((l) => l.id as string));
    const gra = new Map<string, string[]>();
    for (const f of fills) if (ruim.has(f.contactId)) { const k = `${f.preenchidoPorId}|${chaveDia(f.concluidoEm)}`; gra.set(k, [...(gra.get(k) || []), f.contactId]); }
    for (const [k, ids] of gra) if (ids.length >= 10) { const [p, d] = k.split("|"); novo("grafia", p, d, 1, `${ids.length} linhas com escrita suspeita`, ids); }
  }
  return casos.sort((a, b) => (a.situacao === "pend" ? 0 : 1) - (b.situacao === "pend" ? 0 : 1) || b.risco - a.risco || b.dia.localeCompare(a.dia));
}

const MOTIVO: Record<Sinal, string> = { ritmo: "ritmo fora do normal", hifens: "hífens em massa", grafia: "escrita suspeita" };

export async function decidir(caso: Caso, acao: "manter" | "remover" | "reatribuir" | "desfazer", porId: string, paraId?: string | null): Promise<number> {
  await ensureCasos();
  const motivo = `Revisão de créditos (V2): ${MOTIVO[caso.sinal]}`;
  if (acao === "desfazer") {
    const d = (await prisma.$queryRaw<{ situacao: string; paraId: string | null; backup: string }[]>`SELECT "situacao","paraId","backup" FROM "CasoCredito" WHERE "id" = ${caso.id}`)[0];
    if (!d) return 0;
    const backup = JSON.parse(d.backup || "[]") as Backup;
    let n = 0;
    for (const b of backup) {
      const agora = await prisma.contactFill.findUnique({ where: { contactId: b.contactId }, select: { preenchidoPorId: true } });
      if (d.situacao === "removido" && !agora) { await prisma.contactFill.create({ data: { contactId: b.contactId, preenchidoPorId: b.pessoaId, concluidoEm: new Date(b.concluidoEm) } }); n++; }
      if (d.situacao === "reatribuido" && agora?.preenchidoPorId === d.paraId) { await prisma.contactFill.update({ where: { contactId: b.contactId }, data: { preenchidoPorId: b.pessoaId } }); n++; }
      if (n && (d.situacao === "removido" || d.situacao === "reatribuido")) await registrarCredito({ contactId: b.contactId, acao: d.situacao === "removido" ? "dado" : "reatribuido", dePessoaId: d.paraId, paraPessoaId: b.pessoaId, motivo: `${motivo} · desfeito`, porId });
    }
    await prisma.$executeRaw`DELETE FROM "CasoCredito" WHERE "id" = ${caso.id}`;
    return n;
  }
  const atuais = acao === "manter" ? [] : await prisma.contactFill.findMany({ where: { contactId: { in: caso.contactIds }, preenchidoPorId: caso.pessoaId }, select: { contactId: true, preenchidoPorId: true, concluidoEm: true } });
  const backup: Backup = atuais.map((a) => ({ contactId: a.contactId, pessoaId: a.preenchidoPorId, concluidoEm: a.concluidoEm.toISOString() }));
  const ids = atuais.map((a) => a.contactId);
  if (acao === "remover" && ids.length) {
    await prisma.contactFill.deleteMany({ where: { contactId: { in: ids } } });
    await prisma.$executeRaw`DELETE FROM "CreditoOriginal" WHERE "contactId" = ANY(${ids})`.catch(() => 0);
  }
  if (acao === "reatribuir" && ids.length) {
    await prisma.contactFill.updateMany({ where: { contactId: { in: ids } }, data: { preenchidoPorId: paraId! } });
    await prisma.$executeRaw`UPDATE "CreditoOriginal" SET "pessoaId" = ${paraId} WHERE "contactId" = ANY(${ids})`.catch(() => 0);
  }
  if (acao !== "manter") await Promise.all(atuais.map((a) => registrarCredito({ contactId: a.contactId, acao: acao === "remover" ? "removido" : "reatribuido", dePessoaId: a.preenchidoPorId, paraPessoaId: acao === "reatribuir" ? paraId : null, motivo, porId })));
  const situacao = acao === "manter" ? "mantido" : acao === "remover" ? "removido" : "reatribuido";
  await prisma.$executeRaw`INSERT INTO "CasoCredito" ("id","situacao","paraId","backup","porId") VALUES (${caso.id}, ${situacao}, ${paraId ?? null}, ${JSON.stringify(backup)}, ${porId}) ON CONFLICT ("id") DO UPDATE SET "situacao" = EXCLUDED."situacao", "paraId" = EXCLUDED."paraId", "backup" = EXCLUDED."backup", "porId" = EXCLUDED."porId", "em" = NOW()`;
  return ids.length;
}
