// Prazos (V2): os que o admin cria (tabela própria, criada sob demanda) + os que saem das metas
// de cada pessoa (fim do dia, da semana ou do mês, com o progresso da meta). Sem coluna nova em nada.
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { ensureMetaTable } from "@/lib/meta";
import { buildMinhasMetas } from "@/lib/minhas-metas";
import { periodEnd } from "@/lib/meta-progress";
import { OPERATOR_ROLES } from "@/lib/permissions";
import { planilhasV2 } from "@/lib/v2-bases";
import { cached, invalidarCache } from "@/lib/mini-cache";
import { chaveDia } from "@/lib/v2-ldr-calc";
import { listarMetasV2, comProgresso, metasSoV2DaPessoa, type MetaComProgresso } from "@/lib/v2-metas";

export type PrazoV2 = {
  id: string; titulo: string; ate: string; resp: { id: string; nome: string } | null; ok: boolean; manual: boolean;
  progresso: { feito: number; alvo: number; un: string } | null; link: { url: string; rotulo: string } | null;
};

let ensuring: Promise<void> | null = null;
export function ensurePrazos(): Promise<void> {
  ensuring ??= (async () => {
    await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "Prazo" ("id" TEXT PRIMARY KEY, "titulo" TEXT NOT NULL, "ate" TEXT NOT NULL, "responsavelId" TEXT, "baseId" TEXT, "feito" BOOLEAN NOT NULL DEFAULT false, "feitoEm" TIMESTAMP(3), "criadoPorId" TEXT, "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);`);
  })().catch((e) => { ensuring = null; throw e; });
  return ensuring;
}

type Linha = { id: string; titulo: string; ate: string; responsavelId: string | null; baseId: string | null; feito: boolean };
const nomeDe = (u: { name: string | null; email: string }) => u.name || u.email.split("@")[0];
const PRAZO_ROT: Record<string, string> = { diaria: "Meta do dia", semanal: "Meta da semana", mensal: "Meta do mês" };

// Prazos que saem das metas ativas de uma pessoa.
async function prazosDasMetas(userId: string, nome: string, meu: boolean): Promise<PrazoV2[]> {
  const { ativas } = await cached(`v2:prazos-metas:${userId}`, 30000, () => buildMinhasMetas(userId, { marcarVistoAoAbrir: false }));
  const agora = new Date();
  return ativas.map((a) => {
    const fim = new Date(periodEnd(a.prazo, agora).getTime() - 1);
    return {
      id: `meta:${a.id}`, titulo: `${PRAZO_ROT[a.prazo] || "Meta"}: ${a.rotulo}`, ate: chaveDia(fim), resp: { id: userId, nome }, ok: a.alvo > 0 && a.feito >= a.alvo, manual: false,
      progresso: { feito: a.feito, alvo: a.alvo, un: a.tipo === "correcao" ? "correções" : a.tipo === "validacao" ? "validações" : "linhas" },
      link: meu ? { url: "/v2/minhas-metas", rotulo: "Ver meta" } : null,
    };
  });
}

export async function listarPrazos(me: { id: string; nome: string }, admin: boolean): Promise<PrazoV2[]> {
  await ensurePrazos();
  const linhas = await prisma.$queryRaw<Linha[]>`SELECT "id","titulo","ate","responsavelId","baseId","feito" FROM "Prazo"`;
  const visiveis = admin ? linhas : linhas.filter((l) => !l.responsavelId || l.responsavelId === me.id);
  const pessoas = await prisma.user.findMany({ where: { id: { in: [...new Set(visiveis.map((l) => l.responsavelId).filter((x): x is string => !!x))] } }, select: { id: true, name: true, email: true } });
  const nome = new Map(pessoas.map((p) => [p.id, nomeDe(p)]));
  const bases = visiveis.some((l) => l.baseId) ? new Map((await planilhasV2()).planilhas.map((p) => [p.id, p])) : new Map();
  const manuais: PrazoV2[] = visiveis.map((l) => {
    const b = l.baseId ? bases.get(l.baseId) : undefined;
    return {
      id: l.id, titulo: l.titulo, ate: l.ate, ok: l.feito, manual: true,
      resp: l.responsavelId ? { id: l.responsavelId, nome: nome.get(l.responsavelId) || "Pessoa removida" } : null,
      progresso: b ? { feito: b.completas, alvo: b.linhas, un: "linhas" } : null,
      link: b ? { url: `/v2/bases/${b.id}`, rotulo: "Abrir planilha" } : null,
    };
  });
  let dasMetas: PrazoV2[] = [];
  if (admin) {
    await ensureMetaTable();
    const comMeta = new Set((await prisma.meta.findMany({ select: { userId: true } })).map((m) => m.userId));
    const ops = await prisma.user.findMany({ where: { id: { in: [...comMeta] }, role: { in: OPERATOR_ROLES } }, select: { id: true, name: true, email: true } });
    dasMetas = (await Promise.all(ops.map((o) => prazosDasMetas(o.id, nomeDe(o), o.id === me.id).catch(() => [])))).flat();
  } else dasMetas = await prazosDasMetas(me.id, me.nome, true).catch(() => []);
  // Metas da V2 com data final viram prazo (admin vê todas; cada pessoa, as dela e as da equipe).
  const comData: MetaComProgresso[] = (admin ? await comProgresso((await listarMetasV2()).filter((m) => m.periodo === "data")) : (await metasSoV2DaPessoa(me.id)).filter((m) => m.periodo === "data")).filter((m) => m.ate);
  const dasMetasV2: PrazoV2[] = comData.map((m) => {
    const so = m.para === "marcadas" && m.membros.length === 1 ? m.membros[0] : null;
    const feito = !admin && m.para !== "grupo" ? m.membros.find((x) => x.id === me.id)?.feito ?? 0 : m.feito;
    const alvo = !admin && m.para !== "grupo" ? m.qtd : m.alvo;
    return { id: `mv2:${m.id}`, titulo: `Meta: ${m.nome}`, ate: m.ate!, resp: so ? { id: so.id, nome: so.nome } : null, ok: alvo > 0 && feito >= alvo, manual: false, progresso: { feito, alvo, un: m.conta === "correcoes" ? "correções" : m.conta === "validacoes" ? "validações" : "linhas" }, link: { url: admin ? "/v2/metas" : "/v2/minhas-metas", rotulo: "Ver meta" } };
  });
  return [...manuais, ...dasMetas, ...dasMetasV2];
}

export const DATA_OK = /^\d{4}-\d{2}-\d{2}$/;
export async function criarPrazo(p: { titulo: string; ate: string; responsavelId: string | null; baseId: string | null; porId: string }) {
  await ensurePrazos();
  const id = "pz_" + randomBytes(9).toString("base64url");
  await prisma.$executeRaw`INSERT INTO "Prazo" ("id","titulo","ate","responsavelId","baseId","criadoPorId") VALUES (${id}, ${p.titulo}, ${p.ate}, ${p.responsavelId}, ${p.baseId}, ${p.porId})`;
  invalidarCache("v2:prazos");
  return id;
}
export async function prazoPorId(id: string) {
  await ensurePrazos();
  return (await prisma.$queryRaw<Linha[]>`SELECT "id","titulo","ate","responsavelId","baseId","feito" FROM "Prazo" WHERE "id" = ${id}`)[0] ?? null;
}
export async function marcarPrazo(id: string, feito: boolean) {
  await prisma.$executeRaw`UPDATE "Prazo" SET "feito" = ${feito}, "feitoEm" = ${feito ? new Date() : null} WHERE "id" = ${id}`;
}
export async function apagarPrazo(id: string) {
  await prisma.$executeRaw`DELETE FROM "Prazo" WHERE "id" = ${id}`;
}
