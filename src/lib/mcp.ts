// MCP por pessoa: cada pessoa gera uma chave para a IA que usa (Claude, ChatGPT, Gemini…) e escolhe
// o que ela pode ver. Só o hash da chave fica guardado; a chave aparece uma vez. Uma chave ativa
// por pessoa (gerar outra revoga a anterior). O admin vê e revoga. Cada uso vai para a auditoria.
// Nesta etapa as ferramentas só LEEM dados da própria pessoa.
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { CARGO_DESATIVADO } from "@/lib/auditoria-geral";
import { buildMinhasMetas } from "@/lib/minhas-metas";
import { listarPrazos } from "@/lib/v2-prazos";
import { proximasLinhas } from "@/lib/v2-meu-dia";
import { carregarFilaCorrecoes } from "@/lib/correcoes-fila";
import { podePessoa } from "@/lib/permissoes-pessoa";
import { metasSoV2DaPessoa } from "@/lib/v2-metas";
import { FERRAMENTAS_EQUIPE } from "@/lib/mcp-equipe";
import { FERRAMENTAS_ESCRITA } from "@/lib/mcp-escrita";
import { isAdmin } from "@/lib/permissions";

export const IAS = ["Claude", "ChatGPT", "Gemini", "Outra"] as const;
export const ESCOPOS = [
  ["metas", "Ver minhas metas e rendimento"],
  ["prazos", "Ver meus prazos"],
  ["linhas", "Ver minhas linhas a preencher"],
  ["correcoes", "Ver minha fila de correções"],
  ["equipe", "Ver tudo da equipe (só administrador)"],
  ["escrita", "Criar metas e prazos pela IA (só administrador)"],
] as const;
export type Escopo = (typeof ESCOPOS)[number][0];
// Escopos que só o administrador pode escolher (e que valem só enquanto ele for administrador).
export const ESCOPOS_ADMIN: Escopo[] = ["equipe", "escrita"];
export const escoposDoCargo = (escopos: Escopo[], role: string) => escopos.filter((e) => !ESCOPOS_ADMIN.includes(e) || isAdmin(role));
export const VALIDADES = { "30": 30, "90": 90, "365": 365 } as const;

let ensuring: Promise<void> | null = null;
function ensureChaves(): Promise<void> {
  ensuring ??= prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "ChaveMcp" ("id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "ia" TEXT NOT NULL, "escopos" TEXT NOT NULL, "hash" TEXT NOT NULL UNIQUE, "prefixo" TEXT NOT NULL, "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "expiraEm" TIMESTAMP(3) NOT NULL, "ultimoUso" TIMESTAMP(3), "usos" INTEGER NOT NULL DEFAULT 0, "revogadaEm" TIMESTAMP(3), "revogadaPor" TEXT);`).then(() => undefined).catch((e) => { ensuring = null; throw e; });
  return ensuring;
}
export const hashDaChave = (chave: string) => createHash("sha256").update(chave).digest("hex");

export type Chave = { id: string; userId: string; ia: string; escopos: Escopo[]; prefixo: string; criadaEm: string; expiraEm: string; ultimoUso: string | null; usos: number };
type Linha = Omit<Chave, "escopos" | "criadaEm" | "expiraEm" | "ultimoUso"> & { escopos: string; criadaEm: Date; expiraEm: Date; ultimoUso: Date | null };
const paraChave = (l: Linha): Chave => ({ ...l, escopos: JSON.parse(l.escopos), criadaEm: l.criadaEm.toISOString(), expiraEm: l.expiraEm.toISOString(), ultimoUso: l.ultimoUso?.toISOString() ?? null });

export async function chaveAtivaDe(userId: string): Promise<Chave | null> {
  await ensureChaves();
  const l = (await prisma.$queryRaw<Linha[]>`SELECT "id","userId","ia","escopos","prefixo","criadaEm","expiraEm","ultimoUso","usos" FROM "ChaveMcp" WHERE "userId" = ${userId} AND "revogadaEm" IS NULL AND "expiraEm" > NOW() ORDER BY "criadaEm" DESC LIMIT 1`)[0];
  return l ? paraChave(l) : null;
}
export async function chavesAtivas(): Promise<(Chave & { nome: string })[]> {
  await ensureChaves();
  const ls = await prisma.$queryRaw<(Linha & { nome: string | null; email: string })[]>`SELECT c."id",c."userId",c."ia",c."escopos",c."prefixo",c."criadaEm",c."expiraEm",c."ultimoUso",c."usos",u."name" AS nome,u."email" FROM "ChaveMcp" c JOIN "User" u ON u.id = c."userId" WHERE c."revogadaEm" IS NULL AND c."expiraEm" > NOW() ORDER BY c."expiraEm" ASC`;
  return ls.map((l) => ({ ...paraChave(l), nome: l.nome || l.email }));
}

export async function gerarChave(userId: string, ia: string, escopos: Escopo[], dias: number): Promise<{ chave: string; registro: Chave }> {
  await ensureChaves();
  await prisma.$executeRaw`UPDATE "ChaveMcp" SET "revogadaEm" = NOW(), "revogadaPor" = ${userId} WHERE "userId" = ${userId} AND "revogadaEm" IS NULL`;
  const chave = "ldr_" + randomBytes(32).toString("base64url");
  const id = "mcp_" + randomBytes(9).toString("base64url");
  await prisma.$executeRaw`INSERT INTO "ChaveMcp" ("id","userId","ia","escopos","hash","prefixo","expiraEm") VALUES (${id}, ${userId}, ${ia}, ${JSON.stringify(escopos)}, ${hashDaChave(chave)}, ${chave.slice(0, 10)}, ${new Date(Date.now() + dias * 864e5)})`;
  return { chave, registro: (await chaveAtivaDe(userId))! };
}
export async function revogar(id: string, porId: string): Promise<{ userId: string } | null> {
  await ensureChaves();
  const r = await prisma.$queryRaw<{ userId: string }[]>`UPDATE "ChaveMcp" SET "revogadaEm" = NOW(), "revogadaPor" = ${porId} WHERE "id" = ${id} AND "revogadaEm" IS NULL RETURNING "userId"`;
  return r[0] ?? null;
}

// Confere a chave que a IA mandou: existe, não foi revogada, não venceu e a pessoa está ativa.
export async function autenticar(bearer: string | null): Promise<{ chave: Chave; user: { id: string; nome: string; role: string } } | null> {
  if (!bearer?.startsWith("ldr_")) return null;
  await ensureChaves();
  const l = (await prisma.$queryRaw<Linha[]>`SELECT "id","userId","ia","escopos","prefixo","criadaEm","expiraEm","ultimoUso","usos" FROM "ChaveMcp" WHERE "hash" = ${hashDaChave(bearer)} AND "revogadaEm" IS NULL AND "expiraEm" > NOW()`)[0];
  if (!l) return null;
  const u = await prisma.user.findUnique({ where: { id: l.userId }, select: { id: true, name: true, email: true, role: true } });
  if (!u || u.role === CARGO_DESATIVADO) return null;
  const chave = paraChave(l);
  return { chave: { ...chave, escopos: escoposDoCargo(chave.escopos, u.role) }, user: { id: u.id, nome: u.name || u.email, role: u.role } };
}
export async function marcarUso(id: string) {
  await prisma.$executeRaw`UPDATE "ChaveMcp" SET "ultimoUso" = NOW(), "usos" = "usos" + 1 WHERE "id" = ${id}`;
}

// ---------- Ferramentas (só leitura, dados da própria pessoa) ----------
type Pessoa = { id: string; nome: string; role: string };
export type Ferramenta = { name: string; title: string; description: string; escopo: Escopo; inputSchema: Record<string, unknown>; rodar: (p: Pessoa, args: Record<string, unknown>) => Promise<unknown>; escrita?: boolean };
const semEntrada = { type: "object", properties: {}, additionalProperties: false };

export const FERRAMENTAS: Ferramenta[] = [
  {
    name: "minhas_metas", title: "Minhas metas", escopo: "metas", inputSchema: semEntrada,
    description: "Metas ativas da pessoa no LDR Hub (dia, semana, mês ou até uma data): quanto já fez, o alvo e a situação.",
    rodar: async (p) => {
      const [{ ativas }, extras] = await Promise.all([buildMinhasMetas(p.id, { marcarVistoAoAbrir: false }), metasSoV2DaPessoa(p.id).catch(() => [])]);
      return {
        metas: [
          ...ativas.map((a) => ({ meta: a.rotulo, periodo: a.prazo, feito: a.feito, alvo: a.alvo, faltam: Math.max(0, a.alvo - a.feito), situacao: a.status === "ok" ? "no ritmo" : a.status === "risco" ? "em risco" : "atrasada" })),
          ...extras.map((m) => { const feito = m.para === "grupo" ? m.feito : m.membros.find((x) => x.id === p.id)?.feito ?? 0; return { meta: m.nome, periodo: m.periodo === "data" ? `até ${m.ate}` : m.periodo, feito, alvo: m.qtd, faltam: Math.max(0, m.qtd - feito), equipe: m.para === "grupo" }; }),
        ],
      };
    },
  },
  {
    name: "meus_prazos", title: "Meus prazos", escopo: "prazos", inputSchema: semEntrada,
    description: "Prazos em aberto da pessoa e da equipe no LDR Hub, com a data final (AAAA-MM-DD) e o progresso. Útil para colocar na agenda.",
    rodar: async (p) => ({
      prazos: (await listarPrazos({ id: p.id, nome: p.nome }, false)).filter((x) => !x.ok && (!x.resp || x.resp.id === p.id)).sort((a, b) => a.ate.localeCompare(b.ate))
        .map((x) => ({ prazo: x.titulo, ate: x.ate, de: x.resp ? "você" : "equipe", progresso: x.progresso ? `${x.progresso.feito} de ${x.progresso.alvo} ${x.progresso.un}` : null })),
    }),
  },
  {
    name: "linhas_a_preencher", title: "Linhas a preencher", escopo: "linhas", inputSchema: semEntrada,
    description: "Próximas linhas incompletas da carteira da pessoa (cidade, UF, planilha) e os campos que faltam.",
    rodar: async (p) => {
      const { lista, incompletas } = await proximasLinhas(p.id, 25);
      return { incompletas_na_carteira: incompletas, proximas: lista.map((l) => ({ cidade: l.cidade, uf: l.uf, planilha: l.baseNome, faltam: l.faltam })) };
    },
  },
  {
    name: "fila_de_correcoes", title: "Fila de correções", escopo: "correcoes", inputSchema: semEntrada,
    description: "Telefones marcados como errados que esperam um número novo, na fila da pessoa.",
    rodar: async (p) => {
      if (!(await podePessoa(p.id, p.role, "corrections.write"))) return { erro: "Sua conta não tem permissão para corrigir telefones." };
      const { pending } = await carregarFilaCorrecoes({ user: { id: p.id } } as never, { semCampanha: false });
      return { na_fila: pending.length, primeiras: pending.slice(0, 20).map((c) => ({ cidade: c.contact.cidade, uf: c.contact.estado, telefone_atual: c.oldValue, motivo: c.reason, campanha: c.contact.campanha })) };
    },
  },
];
const DA_EQUIPE: Ferramenta[] = FERRAMENTAS_EQUIPE.map((f) => ({ ...f, escopo: "equipe" as const }));
const DE_ESCRITA: Ferramenta[] = FERRAMENTAS_ESCRITA.map((f) => ({ ...f, escopo: "escrita" as const, escrita: true }));
export const ferramentasDo = (escopos: Escopo[]) => [...FERRAMENTAS, ...DA_EQUIPE, ...DE_ESCRITA].filter((f) => escopos.includes(f.escopo));
