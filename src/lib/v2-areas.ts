// Metas da equipe por área (V2): Saúde, Municipal, Estadual, Educação… numa fila que o admin ordena.
// A "da vez" é a primeira área que ainda não bateu a meta de % de linhas atualizadas.
// Linha atualizada = revisada (botão Confirmar) dentro da janela (6 meses por padrão).
// Tudo em tabelas próprias, criadas sob demanda — Base e Contact não ganham coluna.
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { cachedSWR, invalidarCache } from "@/lib/mini-cache";

export type Area = { id: string; nome: string; metaPct: number; ordem: number; icone: string };
export type AreaComPct = Area & { linhas: number; atualizadas: number; pct: number; situacao: "ok" | "vez" | "fila"; posicao: number };

// Uma criação só, mesmo com várias chamadas ao mesmo tempo (o Postgres falha se duas criam a mesma tabela juntas).
let ensuring: Promise<void> | null = null;
export function ensureAreas(): Promise<void> {
  ensuring ??= criarTabelasAreas().catch((e) => { ensuring = null; throw e; });
  return ensuring;
}
async function criarTabelasAreas() {
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "Area" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL, "metaPct" INTEGER NOT NULL DEFAULT 90, "ordem" INTEGER NOT NULL DEFAULT 0, "icone" TEXT NOT NULL DEFAULT 'banco');`);
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "BaseArea" ("baseId" TEXT PRIMARY KEY, "areaId" TEXT NOT NULL, "confirmadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);`);
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "LinhaRevisada" ("contactId" TEXT PRIMARY KEY, "revisadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "porId" TEXT);`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "LinhaRevisada_revisadoEm_idx" ON "LinhaRevisada" ("revisadoEm");`);
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "Config" ("chave" TEXT PRIMARY KEY, "valor" TEXT NOT NULL);`);
  // Primeira vez: as quatro áreas do roteiro, nesta ordem.
  await prisma.$executeRawUnsafe(`INSERT INTO "Area" ("id","nome","metaPct","ordem","icone") VALUES
    ('saude','Saúde',90,1,'coracao'),('municipal','Municipal',90,2,'casa'),('estadual','Estadual',90,3,'mapa'),('educacao','Educação',85,4,'alvo')
    ON CONFLICT ("id") DO NOTHING;`);
}

export async function lerConfig(chave: string, padrao: string): Promise<string> {
  await ensureAreas();
  const r = await prisma.$queryRaw<{ valor: string }[]>`SELECT "valor" FROM "Config" WHERE "chave" = ${chave}`;
  return r[0]?.valor ?? padrao;
}
export async function gravarConfig(chave: string, valor: string) {
  await ensureAreas();
  await prisma.$executeRaw`INSERT INTO "Config" ("chave","valor") VALUES (${chave}, ${valor}) ON CONFLICT ("chave") DO UPDATE SET "valor" = EXCLUDED."valor"`;
  invalidarCache("v2:areas");
}
export const JANELAS = [3, 6, 12] as const;
export async function janelaMeses(): Promise<number> {
  const v = Number(await lerConfig("janela_meses", "6"));
  return (JANELAS as readonly number[]).includes(v) ? v : 6;
}

// Sugestão de área pelo nome da planilha ("Secretaria Municipal de Saúde - Sul" → Saúde).
const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export function sugerirArea(nomeBase: string): string | null {
  const n = sem(nomeBase);
  if (/saude/.test(n)) return "saude";
  if (/educa|escola|aluno/.test(n)) return "educacao";
  if (/estadua|dos estados|governo do estado/.test(n)) return "estadual";
  if (/municip|prefeitura|camara|consorcio/.test(n)) return "municipal";
  return null;
}

// Situação de cada área na fila: as que bateram a meta ficam "ok"; a 1ª que não bateu é a "vez".
export function situacaoDaFila<T extends { pct: number; metaPct: number }>(areas: T[]): (T & { situacao: "ok" | "vez" | "fila"; posicao: number })[] {
  let achouVez = false;
  let pos = 0;
  return areas.map((a) => {
    if (a.pct >= a.metaPct) return { ...a, situacao: "ok" as const, posicao: 0 };
    if (!achouVez) { achouVez = true; return { ...a, situacao: "vez" as const, posicao: 0 }; }
    return { ...a, situacao: "fila" as const, posicao: ++pos };
  });
}

export async function areasComPct(): Promise<{ areas: AreaComPct[]; janela: number }> {
  return cachedSWR("v2:areas", 20000, 60000, async () => {
    await ensureAreas();
    const janela = await janelaMeses();
    const desde = new Date(Date.now() - janela * 30.44 * 864e5);
    const areas = await prisma.$queryRaw<Area[]>`SELECT "id","nome","metaPct","ordem","icone" FROM "Area" ORDER BY "ordem","nome"`;
    const contagens = await prisma.$queryRaw<{ areaId: string; linhas: bigint; atualizadas: bigint }[]>`
      SELECT ba."areaId",
             COUNT(c."id") AS linhas,
             COUNT(c."id") FILTER (WHERE lr."revisadoEm" >= ${desde}) AS atualizadas
      FROM "BaseArea" ba
      JOIN "Contact" c ON c."baseId" = ba."baseId" AND c."deletedAt" IS NULL AND c."cidade" IS NOT NULL AND c."cidade" <> ''
      LEFT JOIN "LinhaRevisada" lr ON lr."contactId" = c."id"
      GROUP BY ba."areaId"`;
    const por = new Map(contagens.map((x) => [x.areaId, x]));
    const comPct = areas.map((a) => {
      const c = por.get(a.id);
      const linhas = Number(c?.linhas ?? 0), atualizadas = Number(c?.atualizadas ?? 0);
      return { ...a, linhas, atualizadas, pct: linhas ? Math.round((atualizadas / linhas) * 100) : 0 };
    });
    return { areas: situacaoDaFila(comPct), janela };
  });
}

export async function criarArea(nome: string, metaPct: number) {
  await ensureAreas();
  const id = "ar_" + randomBytes(6).toString("hex");
  await prisma.$executeRaw`INSERT INTO "Area" ("id","nome","metaPct","ordem","icone") VALUES (${id}, ${nome}, ${metaPct}, (SELECT COALESCE(MAX("ordem"),0)+1 FROM "Area"), 'banco')`;
  invalidarCache("v2:areas");
}
export async function reordenarAreas(ids: string[]) {
  await ensureAreas();
  await prisma.$transaction(ids.map((id, i) => prisma.$executeRaw`UPDATE "Area" SET "ordem" = ${i + 1} WHERE "id" = ${id}`));
  invalidarCache("v2:areas");
}

// Planilhas com a área confirmada e a sugerida (para o admin conferir).
export async function basesComArea() {
  await ensureAreas();
  const [bases, ligadas] = await Promise.all([
    prisma.base.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.$queryRaw<{ baseId: string; areaId: string }[]>`SELECT "baseId","areaId" FROM "BaseArea"`,
  ]);
  const m = new Map(ligadas.map((x) => [x.baseId, x.areaId]));
  return bases.map((b) => ({ id: b.id, nome: b.name, areaId: m.get(b.id) ?? null, sugestao: sugerirArea(b.name) }));
}
export async function definirAreaDaBase(baseId: string, areaId: string | null) {
  await ensureAreas();
  if (areaId) await prisma.$executeRaw`INSERT INTO "BaseArea" ("baseId","areaId") VALUES (${baseId}, ${areaId}) ON CONFLICT ("baseId") DO UPDATE SET "areaId" = EXCLUDED."areaId", "confirmadoEm" = now()`;
  else await prisma.$executeRaw`DELETE FROM "BaseArea" WHERE "baseId" = ${baseId}`;
  invalidarCache("v2:areas");
}

export async function revisarLinha(contactId: string, porId: string | null) {
  await ensureAreas();
  await prisma.$executeRaw`INSERT INTO "LinhaRevisada" ("contactId","revisadoEm","porId") VALUES (${contactId}, now(), ${porId}) ON CONFLICT ("contactId") DO UPDATE SET "revisadoEm" = now(), "porId" = EXCLUDED."porId"`;
  invalidarCache("v2:areas");
}
export async function revisadaEm(contactId: string): Promise<Date | null> {
  await ensureAreas();
  const r = await prisma.$queryRaw<{ revisadoEm: Date }[]>`SELECT "revisadoEm" FROM "LinhaRevisada" WHERE "contactId" = ${contactId}`;
  return r[0]?.revisadoEm ?? null;
}

// Quando a área da vez muda (bateu a meta ou o admin mudou a ordem), a equipe recebe um aviso.
// Guarda a última "vez" em Config para avisar só na troca.
export async function conferirVez(): Promise<string | null> {
  try {
    invalidarCache("v2:areas");
    const { areas } = await areasComPct();
    const vez = areas.find((a) => a.situacao === "vez") ?? null;
    const antes = await lerConfig("area_da_vez", "");
    const agora = vez?.id ?? "";
    if (agora === antes) return null;
    await gravarConfig("area_da_vez", agora);
    if (!antes) return null; // primeira vez que o sistema calcula: não é uma troca
    const { avisar } = await import("@/lib/v2-avisos");
    const pessoas = await prisma.user.findMany({ where: { NOT: { role: "desativado" } }, select: { id: true } });
    const titulo = vez ? `${vez.nome} agora é a área da vez` : "Todas as áreas estão na meta";
    const detalhe = vez ? `${vez.pct}% atualizado · meta ${vez.metaPct}%` : null;
    for (const p of pessoas) await avisar(p.id, { tipo: "area", titulo, detalhe, link: "/v2" });
    return agora;
  } catch (e) {
    console.error("[areas] conferirVez falhou:", (e as Error).message);
    return null;
  }
}
