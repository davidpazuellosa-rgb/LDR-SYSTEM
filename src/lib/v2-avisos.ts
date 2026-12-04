// Notificações da V2 (sino): avisos para uma pessoa, lidos ou não. Tabela própria, criada sob demanda.
// Avisar NUNCA derruba a ação principal: se falhar, vai para o log do servidor.
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";

export type Aviso = { id: string; tipo: string; titulo: string; detalhe: string | null; link: string | null; criadoEm: Date; lidoEm: Date | null };

let ensured = false;
export async function ensureAvisos() {
  if (ensured) return;
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "Aviso" (
    "id" TEXT PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "detalhe" TEXT,
    "link" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lidoEm" TIMESTAMP(3)
  );`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "Aviso_userId_criadoEm_idx" ON "Aviso" ("userId", "criadoEm" DESC);`);
  ensured = true;
}

export async function avisar(userId: string, a: { tipo: string; titulo: string; detalhe?: string | null; link?: string | null }) {
  try {
    await ensureAvisos();
    const id = "av_" + randomBytes(9).toString("base64url");
    await prisma.$executeRaw`INSERT INTO "Aviso" ("id","userId","tipo","titulo","detalhe","link") VALUES (${id}, ${userId}, ${a.tipo}, ${a.titulo.slice(0, 160)}, ${a.detalhe?.slice(0, 300) ?? null}, ${a.link ?? null})`;
  } catch (e) {
    console.error("[avisos] não foi possível avisar:", (e as Error).message);
  }
}

export async function listarAvisos(userId: string, limite = 50): Promise<{ avisos: Aviso[]; naoLidos: number }> {
  await ensureAvisos();
  const [avisos, n] = await Promise.all([
    prisma.$queryRaw<Aviso[]>`SELECT "id","tipo","titulo","detalhe","link","criadoEm","lidoEm" FROM "Aviso" WHERE "userId" = ${userId} ORDER BY "criadoEm" DESC LIMIT ${limite}`,
    prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n FROM "Aviso" WHERE "userId" = ${userId} AND "lidoEm" IS NULL`,
  ]);
  return { avisos, naoLidos: Number(n[0]?.n ?? 0) };
}

// Marca como lidos os avisos DA PRÓPRIA pessoa (ids de outra pessoa são ignorados).
export async function marcarLidos(userId: string, ids: string[] | "todos") {
  await ensureAvisos();
  if (ids === "todos") {
    await prisma.$executeRaw`UPDATE "Aviso" SET "lidoEm" = now() WHERE "userId" = ${userId} AND "lidoEm" IS NULL`;
  } else if (ids.length) {
    await prisma.$executeRaw`UPDATE "Aviso" SET "lidoEm" = now() WHERE "userId" = ${userId} AND "lidoEm" IS NULL AND "id" = ANY(${ids.slice(0, 200)})`;
  }
}
