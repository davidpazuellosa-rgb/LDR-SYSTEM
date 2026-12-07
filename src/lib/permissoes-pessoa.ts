// Permissões por pessoa: cada pessoa começa com o que o cargo dá (can) e o admin liga ou desliga
// cada permissão. Guardado à parte (PermissaoUsuario, criada sob demanda); o admin sempre pode tudo.
import { prisma } from "@/lib/prisma";
import { can, type Action } from "@/lib/permissions";
import { cached, invalidarCache } from "@/lib/mini-cache";

export const PERMISSOES_PESSOA: [Action, string][] = [
  ["data.export", "Exportar dados"],
  ["data.import", "Importar planilhas"],
  ["contacts.delete", "Excluir"],
  ["corrections.write", "Corrigir telefones"],
];

let ensuring: Promise<void> | null = null;
function ensurePermissoes(): Promise<void> {
  ensuring ??= prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "PermissaoUsuario" ("userId" TEXT NOT NULL, "acao" TEXT NOT NULL, "ligado" BOOLEAN NOT NULL, "porId" TEXT, "em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY ("userId","acao"));`).then(() => undefined).catch((e) => { ensuring = null; throw e; });
  return ensuring;
}

async function excecoes(userId: string): Promise<Map<string, boolean>> {
  return cached(`perm:${userId}`, 8000, async () => {
    await ensurePermissoes();
    const r = await prisma.$queryRaw<{ acao: string; ligado: boolean }[]>`SELECT "acao","ligado" FROM "PermissaoUsuario" WHERE "userId" = ${userId}`;
    return new Map(r.map((x) => [x.acao, x.ligado]));
  });
}

// Pura: o cargo dá a base; a exceção da pessoa vence. Admin pode tudo.
export function decidir(role: string | null | undefined, acao: Action, excecao: boolean | undefined): boolean {
  if (role === "admin") return true;
  if (!role || role === "desativado") return false;
  return excecao ?? can(role, acao);
}

export async function podePessoa(userId: string | null | undefined, role: string | null | undefined, acao: Action): Promise<boolean> {
  if (role === "admin") return true;
  if (!userId) return can(role, acao);
  try { return decidir(role, acao, (await excecoes(userId)).get(acao)); } catch { return can(role, acao); }
}

export async function permissoesDe(userId: string, role: string): Promise<{ acao: Action; rotulo: string; ligado: boolean; doCargo: boolean }[]> {
  const ex = await excecoes(userId).catch(() => new Map<string, boolean>());
  return PERMISSOES_PESSOA.map(([acao, rotulo]) => ({ acao, rotulo, ligado: decidir(role, acao, ex.get(acao)), doCargo: !ex.has(acao) }));
}

// ligado = null volta ao que o cargo dá.
export async function definirPermissao(userId: string, acao: Action, ligado: boolean | null, porId: string | null) {
  await ensurePermissoes();
  if (ligado === null) await prisma.$executeRaw`DELETE FROM "PermissaoUsuario" WHERE "userId" = ${userId} AND "acao" = ${acao}`;
  else await prisma.$executeRaw`INSERT INTO "PermissaoUsuario" ("userId","acao","ligado","porId") VALUES (${userId}, ${acao}, ${ligado}, ${porId}) ON CONFLICT ("userId","acao") DO UPDATE SET "ligado" = EXCLUDED."ligado", "porId" = EXCLUDED."porId", "em" = NOW()`;
  invalidarCache(`perm:${userId}`);
}
