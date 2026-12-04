// Consulta da auditoria para a tela do administrador e para os CSV. Só leitura.
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ensureAuditoriaGeral } from "@/lib/auditoria-geral";

export const ROTULOS_ACAO: Record<string, string> = {
  "login.ok": "Entrou no sistema", "login.falha": "Tentativa de login recusada", "logout": "Saiu do sistema",
  "senha.definida": "Definiu a senha", "senha.recuperada": "Recuperou a senha", "senha.recuperacao_pedida": "Pediu recuperação de senha",
  "usuario.criado": "Convidou usuário", "usuario.nome": "Mudou nome de usuário", "usuario.cargo": "Mudou cargo de usuário",
  "usuario.convite_reenviado": "Reenviou convite", "usuario.desativado": "Desativou usuário", "usuario.reativado": "Reativou usuário",
  "usuario.proprietario": "Mudou proprietário vinculado", "usuario.v2_ligada": "Ligou a V2 para usuário", "metas.areas": "Mudou as metas por área", "usuario.v2_desligada": "Voltou usuário para a V1", "usuario.removido_retroativo": "Remoção registrada depois (retroativa)",
  "convite.link_gerado": "Gerou convite",
  "exportacao": "Exportou dados", "importacao": "Importou planilha",
  "exclusao.contato": "Excluiu contato", "exclusao.planilha": "Excluiu planilha", "exclusao.orgao": "Excluiu órgão",
  "exclusao.definitiva": "Excluiu de vez (lixeira)", "restauracao": "Restaurou da lixeira",
  "integracao.hubspot": "Sincronizou HubSpot", "integracao.aluno_a_bordo": "Sincronizou Aluno a Bordo",
  "backup.gerado": "Gerou backup", "sistema.auditoria_verificada": "Verificação automática da auditoria",
  "sistema.auditoria_compactada": "Compactação da auditoria", "auditoria.consulta": "Consultou a auditoria", "auditoria.exportacao": "Baixou a auditoria",
};
export const rotuloAcao = (a: string) => ROTULOS_ACAO[a] ?? a;

export type Filtro = { pessoa?: string; acao?: string; de?: string; ate?: string };
const DATA = /^\d{4}-\d{2}-\d{2}$/;

export function lerFiltro(sp: Record<string, string | string[] | undefined>): Filtro {
  const g = (k: string) => { const v = sp[k]; return (Array.isArray(v) ? v[0] : v)?.trim() || undefined; };
  const de = g("de"), ate = g("ate");
  return { pessoa: g("pessoa"), acao: g("acao"), de: de && DATA.test(de) ? de : undefined, ate: ate && DATA.test(ate) ? ate : undefined };
}

function onde(f: Filtro): Prisma.Sql {
  const c: Prisma.Sql[] = [];
  if (f.pessoa) c.push(Prisma.sql`("atorId" = ${f.pessoa} OR "alvoId" = ${f.pessoa})`);
  if (f.acao) c.push(Prisma.sql`"acao" = ${f.acao}`);
  // Datas valem para o dia de Brasília.
  if (f.de) c.push(Prisma.sql`"em" >= ${new Date(`${f.de}T00:00:00-03:00`)}`);
  if (f.ate) c.push(Prisma.sql`"em" < ${new Date(new Date(`${f.ate}T00:00:00-03:00`).getTime() + 86400000)}`);
  return c.length ? Prisma.sql`WHERE ${Prisma.join(c, " AND ")}` : Prisma.empty;
}

export type LinhaAuditoria = {
  seq: bigint; em: Date; acao: string; atorId: string | null; atorNome: string | null; atorCargo: string | null;
  alvoTipo: string | null; alvoId: string | null; alvoNome: string | null; detalhes: string | null; ip: string | null; agente: string | null; hash: string;
};

export async function consultarAuditoria(f: Filtro, limite: number, deslocamento = 0) {
  await ensureAuditoriaGeral();
  const w = onde(f);
  const [linhas, tot] = await Promise.all([
    prisma.$queryRaw<LinhaAuditoria[]>`SELECT "seq","em","acao","atorId","atorNome","atorCargo","alvoTipo","alvoId","alvoNome","detalhes","ip","agente","hash" FROM "AuditoriaGeral" ${w} ORDER BY "seq" DESC LIMIT ${limite} OFFSET ${deslocamento}`,
    prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "AuditoriaGeral" ${w}`,
  ]);
  return { linhas, total: tot[0]?.n ?? 0 };
}

export async function acoesExistentes(): Promise<string[]> {
  await ensureAuditoriaGeral();
  const r = await prisma.$queryRaw<{ acao: string }[]>`SELECT DISTINCT "acao" FROM "AuditoriaGeral" ORDER BY 1`;
  return r.map((x) => x.acao);
}

// CSV seguro para planilha: aspas duplicadas e proteção contra fórmula (= + - @) no começo da célula.
export function celulaCsv(v: unknown): string {
  let s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}
export const linhaCsv = (cols: unknown[]) => cols.map(celulaCsv).join(";");

export async function csvDeAuditoria(f: Filtro): Promise<string> {
  const { linhas } = await consultarAuditoria(f, 50000, 0);
  const out = [linhaCsv(["seq", "data_hora_utc", "acao", "pessoa", "cargo", "alvo_tipo", "alvo", "detalhes", "ip", "navegador", "hash"])];
  for (const l of linhas) out.push(linhaCsv([String(l.seq), l.em, rotuloAcao(l.acao), l.atorNome, l.atorCargo, l.alvoTipo, l.alvoNome, l.detalhes, l.ip, l.agente, l.hash]));
  return "﻿" + out.join("\r\n") + "\r\n";
}
