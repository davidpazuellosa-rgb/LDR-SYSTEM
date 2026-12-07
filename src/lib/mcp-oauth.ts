// Login da IA no LDR Hub (OAuth 2.1 com PKCE), para conectores que não aceitam chave no cabeçalho
// (Claude na web, ChatGPT). Fluxo: a IA se cadastra sozinha (registro dinâmico), abre a tela de
// autorização, a pessoa entra e escolhe o que a IA pode ver e a validade, e a IA troca o código pela
// chave — a mesma chave do MCP por pessoa (aparece em Minhas conexões e o admin pode revogar).
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { gerarChave, ESCOPOS, VALIDADES, type Escopo } from "@/lib/mcp";

export const origemPublica = (req: Request) => {
  const env = process.env.AUTH_URL || process.env.NEXTAUTH_URL;
  if (env) { try { return new URL(env).origin; } catch { /* segue */ } }
  const u = new URL(req.url), proto = req.headers.get("x-forwarded-proto") || u.protocol.replace(":", ""), host = req.headers.get("x-forwarded-host") || req.headers.get("host") || u.host;
  return `${proto}://${host}`;
};
const base = () => process.env.NEXT_PUBLIC_BASE_PATH || "";
export const metadadosAutorizacao = (origem: string) => ({
  issuer: origem,
  authorization_endpoint: `${origem}${base()}/oauth/autorizar`,
  token_endpoint: `${origem}${base()}/api/oauth/token`,
  registration_endpoint: `${origem}${base()}/api/oauth/register`,
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code"],
  code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"],
  scopes_supported: ESCOPOS.map(([k]) => k),
});
export const metadadosRecurso = (origem: string) => ({
  resource: `${origem}${base()}/api/mcp`,
  authorization_servers: [origem],
  scopes_supported: ESCOPOS.map(([k]) => k),
  bearer_methods_supported: ["header"],
  resource_name: "LDR Hub",
});

let ensuring: Promise<void> | null = null;
function ensureOauth(): Promise<void> {
  ensuring ??= (async () => {
    await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "OauthCliente" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL, "redirectUris" TEXT NOT NULL, "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);`);
    await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "OauthCodigo" ("hash" TEXT PRIMARY KEY, "clienteId" TEXT NOT NULL, "userId" TEXT NOT NULL, "redirectUri" TEXT NOT NULL, "challenge" TEXT NOT NULL, "escopos" TEXT NOT NULL, "dias" INTEGER NOT NULL, "expiraEm" TIMESTAMP(3) NOT NULL, "usadoEm" TIMESTAMP(3));`);
  })().catch((e) => { ensuring = null; throw e; });
  return ensuring;
}
const sha = (s: string) => createHash("sha256").update(s).digest();
export const desafioDe = (verificador: string) => sha(verificador).toString("base64url");

// Só aceita voltar para https (ou http em localhost, para testes).
export function redirectValido(u: string): boolean {
  try { const x = new URL(u); return x.protocol === "https:" || (x.protocol === "http:" && ["localhost", "127.0.0.1"].includes(x.hostname)); } catch { return false; }
}

export async function registrarCliente(nome: string, redirectUris: string[]): Promise<{ id: string }> {
  await ensureOauth();
  const id = "cli_" + randomBytes(12).toString("base64url");
  await prisma.$executeRaw`INSERT INTO "OauthCliente" ("id","nome","redirectUris") VALUES (${id}, ${nome.slice(0, 40) || "IA"}, ${JSON.stringify(redirectUris)})`;
  return { id };
}
export async function cliente(id: string): Promise<{ id: string; nome: string; redirectUris: string[] } | null> {
  await ensureOauth();
  const r = (await prisma.$queryRaw<{ id: string; nome: string; redirectUris: string }[]>`SELECT "id","nome","redirectUris" FROM "OauthCliente" WHERE "id" = ${id}`)[0];
  return r ? { ...r, redirectUris: JSON.parse(r.redirectUris) } : null;
}

export async function criarCodigo(p: { clienteId: string; userId: string; redirectUri: string; challenge: string; escopos: Escopo[]; dias: number }): Promise<string> {
  await ensureOauth();
  const codigo = randomBytes(32).toString("base64url");
  await prisma.$executeRaw`INSERT INTO "OauthCodigo" ("hash","clienteId","userId","redirectUri","challenge","escopos","dias","expiraEm") VALUES (${sha(codigo).toString("hex")}, ${p.clienteId}, ${p.userId}, ${p.redirectUri}, ${p.challenge}, ${JSON.stringify(p.escopos)}, ${p.dias}, ${new Date(Date.now() + 10 * 60000)})`;
  return codigo;
}

// Troca o código (uma vez só, em até 10 min, com o verificador PKCE certo) pela chave do MCP.
export async function trocarCodigo(p: { codigo: string; clienteId: string; redirectUri: string; verificador: string }): Promise<{ ok: true; chave: string; dias: number; escopos: Escopo[]; userId: string; ia: string } | { ok: false; erro: string }> {
  await ensureOauth();
  const r = (await prisma.$queryRaw<{ clienteId: string; userId: string; redirectUri: string; challenge: string; escopos: string; dias: number }[]>`UPDATE "OauthCodigo" SET "usadoEm" = NOW() WHERE "hash" = ${sha(p.codigo).toString("hex")} AND "usadoEm" IS NULL AND "expiraEm" > NOW() RETURNING "clienteId","userId","redirectUri","challenge","escopos","dias"`)[0];
  if (!r) return { ok: false, erro: "invalid_grant" };
  if (r.clienteId !== p.clienteId || r.redirectUri !== p.redirectUri || desafioDe(p.verificador) !== r.challenge) return { ok: false, erro: "invalid_grant" };
  const cli = await cliente(r.clienteId);
  const escopos = JSON.parse(r.escopos) as Escopo[];
  const { chave } = await gerarChave(r.userId, cli?.nome || "IA", escopos, r.dias);
  return { ok: true, chave, dias: r.dias, escopos, userId: r.userId, ia: cli?.nome || "IA" };
}

export const validadeEmDias = (v: string) => VALIDADES[v as keyof typeof VALIDADES] ?? 90;
