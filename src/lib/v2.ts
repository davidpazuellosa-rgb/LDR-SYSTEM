// LDR Hub V2 — liberação por pessoa.
//
// A V2 roda dentro do mesmo sistema e do mesmo banco da V1. O administrador liga a V2 para
// cada pessoa; quem não foi ligado continua na V1, e dá para voltar alguém a qualquer momento.
// A marca fica na coluna "v2" da tabela "UsuarioFicha" (criada pela auditoria geral). A coluna
// nasce por ADD COLUMN IF NOT EXISTS, com padrão false: a V1 ignora o que não conhece.
import { prisma } from "@/lib/prisma";
import { ensureAuditoriaGeral } from "@/lib/auditoria-geral";
import { cached, invalidarCache } from "@/lib/mini-cache";

let ensured = false;
export async function ensureColunaV2() {
  if (ensured) return;
  await ensureAuditoriaGeral();
  await prisma.$executeRawUnsafe(`ALTER TABLE "UsuarioFicha" ADD COLUMN IF NOT EXISTS "v2" BOOLEAN NOT NULL DEFAULT false;`);
  ensured = true;
}

// A pessoa abre a V2? Lida a cada página (cache curto, igual ao cargo). Falha = V1, nunca trava.
export async function usaV2(userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  try {
    return await cached(`v2:${userId}`, 8000, async () => {
      await ensureColunaV2();
      const r = await prisma.$queryRaw<{ v2: boolean }[]>`SELECT "v2" FROM "UsuarioFicha" WHERE "userId" = ${userId}`;
      return r[0]?.v2 === true;
    });
  } catch (e) {
    console.error("[v2] usaV2 falhou:", (e as Error).message);
    return false;
  }
}

export async function definirV2(userId: string, ligado: boolean) {
  await ensureColunaV2();
  await prisma.$executeRaw`INSERT INTO "UsuarioFicha" ("userId","v2") VALUES (${userId}, ${ligado})
    ON CONFLICT ("userId") DO UPDATE SET "v2" = EXCLUDED."v2"`;
  invalidarCache(`v2:${userId}`);
}

// Ids de quem já está na V2 (para a tela de Usuários).
export async function usuariosNaV2(): Promise<Set<string>> {
  await ensureColunaV2();
  const r = await prisma.$queryRaw<{ userId: string }[]>`SELECT "userId" FROM "UsuarioFicha" WHERE "v2" = true`;
  return new Set(r.map((x) => x.userId));
}

// Para onde a raiz do sistema manda a pessoa.
export function inicioDe(v2: boolean): string {
  return v2 ? "/v2" : "/dashboard";
}
