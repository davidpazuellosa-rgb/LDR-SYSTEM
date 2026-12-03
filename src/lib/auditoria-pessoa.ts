// Relatório "tudo que esta pessoa fez" (serve para quem foi desativada ou removida).
// Une AuditoriaGeral, CelulaLog, CreditoLog e BaseEvento. Só leitura.
import { prisma } from "@/lib/prisma";
import { ensureAuditoriaGeral, CARGO_DESATIVADO } from "@/lib/auditoria-geral";
import { rotuloAcao, linhaCsv } from "@/lib/auditoria-consulta";

export type PessoaLista = { id: string; nome: string; email: string | null; cargo: string; situacao: "ativa" | "desativada" | "removida" };

export async function listarPessoas(): Promise<PessoaLista[]> {
  await ensureAuditoriaGeral();
  const us = await prisma.user.findMany({ select: { id: true, name: true, email: true, role: true }, orderBy: { name: "asc" } });
  const lista: PessoaLista[] = us.map((u) => ({ id: u.id, nome: u.name || u.email, email: u.email, cargo: u.role, situacao: u.role === CARGO_DESATIVADO ? "desativada" : "ativa" }));
  const ids = new Set(us.map((u) => u.id));
  const fora = await prisma.$queryRaw<{ alvoId: string; alvoNome: string | null }[]>`
    SELECT DISTINCT ON ("alvoId") "alvoId","alvoNome" FROM "AuditoriaGeral" WHERE "alvoTipo" = 'usuario' AND "alvoId" IS NOT NULL ORDER BY "alvoId","seq" DESC`;
  for (const f of fora) if (!ids.has(f.alvoId)) lista.push({ id: f.alvoId, nome: f.alvoNome || f.alvoId, email: f.alvoNome, cargo: "—", situacao: "removida" });
  return lista;
}

export type RelatorioPessoa = {
  id: string;
  nome: string; email: string | null; cargo: string | null; situacao: "ativa" | "desativada" | "removida" | "desconhecida";
  criadaEm: Date | null; ultimoAcesso: Date | null; concedidoPor: string | null; desativadoEm: Date | null; desativadoPor: string | null; motivo: string | null;
  edicoes: { total: number; primeira: Date | null; ultima: Date | null; porMes: { mes: string; n: number }[] };
  creditos: { acao: string; n: number }[];
  eventosPlanilha: number;
  auditoria: { total: number; porAcao: { acao: string; n: number }[] };
  arquivosMensais: string[];
};

export async function relatorioDaPessoa(id: string): Promise<RelatorioPessoa> {
  await ensureAuditoriaGeral();
  const [u, ficha] = await Promise.all([
    prisma.user.findUnique({ where: { id }, select: { name: true, email: true, role: true, createdAt: true } }),
    prisma.$queryRaw<{ ultimoAcesso: Date | null; concedidoPorNome: string | null; desativadoEm: Date | null; desativadoPorNome: string | null; motivo: string | null; nome: string | null; email: string | null }[]>`SELECT "ultimoAcesso","concedidoPorNome","desativadoEm","desativadoPorNome","motivo","nome","email" FROM "UsuarioFicha" WHERE "userId" = ${id}`,
  ]);
  const f = ficha[0];
  const nomeRetro = await prisma.$queryRaw<{ alvoNome: string | null }[]>`SELECT "alvoNome" FROM "AuditoriaGeral" WHERE "alvoTipo" = 'usuario' AND "alvoId" = ${id} ORDER BY "seq" DESC LIMIT 1`;
  const [ed, edMes, cred, ev, aud, audAcao, arqs] = await Promise.all([
    prisma.$queryRaw<{ n: number; p: Date | null; u: Date | null }[]>`SELECT count(*)::int AS n, min("em") AS p, max("em") AS u FROM "CelulaLog" WHERE "porId" = ${id}`,
    prisma.$queryRaw<{ mes: string; n: number }[]>`SELECT to_char(date_trunc('month',"em"),'YYYY-MM') AS mes, count(*)::int AS n FROM "CelulaLog" WHERE "porId" = ${id} GROUP BY 1 ORDER BY 1`,
    prisma.$queryRaw<{ acao: string; n: number }[]>`SELECT "acao", count(*)::int AS n FROM "CreditoLog" WHERE "porId" = ${id} OR "paraPessoaId" = ${id} OR "dePessoaId" = ${id} GROUP BY 1 ORDER BY 2 DESC`,
    prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "BaseEvento" WHERE "usuarioId" = ${id}`,
    prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "AuditoriaGeral" WHERE "atorId" = ${id} OR "alvoId" = ${id}`,
    prisma.$queryRaw<{ acao: string; n: number }[]>`SELECT "acao", count(*)::int AS n FROM "AuditoriaGeral" WHERE "atorId" = ${id} OR "alvoId" = ${id} GROUP BY 1 ORDER BY 2 DESC`,
    prisma.$queryRaw<{ arquivo: string }[]>`SELECT "arquivo" FROM "AuditoriaArquivo" WHERE "removidoEm" IS NULL ORDER BY "mes"`,
  ]);
  const cargo = u?.role ?? null;
  return {
    id,
    nome: u?.name || f?.nome || nomeRetro[0]?.alvoNome || u?.email || id,
    email: u?.email ?? f?.email ?? nomeRetro[0]?.alvoNome ?? null,
    cargo,
    situacao: u ? (u.role === CARGO_DESATIVADO ? "desativada" : "ativa") : (nomeRetro.length || f ? "removida" : "desconhecida"),
    criadaEm: u?.createdAt ?? null,
    ultimoAcesso: f?.ultimoAcesso ?? null,
    concedidoPor: f?.concedidoPorNome ?? null,
    desativadoEm: f?.desativadoEm ?? null,
    desativadoPor: f?.desativadoPorNome ?? null,
    motivo: f?.motivo ?? null,
    edicoes: { total: ed[0]?.n ?? 0, primeira: ed[0]?.p ?? null, ultima: ed[0]?.u ?? null, porMes: edMes },
    creditos: cred,
    eventosPlanilha: ev[0]?.n ?? 0,
    auditoria: { total: aud[0]?.n ?? 0, porAcao: audAcao },
    arquivosMensais: arqs.map((a) => a.arquivo),
  };
}

// CSV único com tudo o que a pessoa fez (cada linha diz a fonte).
export async function csvDaPessoa(id: string): Promise<string> {
  const out = [linhaCsv(["fonte", "data_hora_utc", "acao", "alvo", "campo", "de", "para", "detalhes"])];
  const aud = await prisma.$queryRaw<{ em: Date; acao: string; alvoNome: string | null; detalhes: string | null; atorId: string | null }[]>`
    SELECT "em","acao","alvoNome","detalhes","atorId" FROM "AuditoriaGeral" WHERE "atorId" = ${id} OR "alvoId" = ${id} ORDER BY "seq" ASC LIMIT 100000`;
  for (const a of aud) out.push(linhaCsv(["auditoria", a.em, rotuloAcao(a.acao) + (a.atorId === id ? "" : " (feito por outra pessoa sobre esta conta)"), a.alvoNome, "", "", "", a.detalhes]));
  const cel = await prisma.$queryRaw<{ em: Date; baseId: string | null; contactId: string; campo: string; de: string | null; para: string | null }[]>`
    SELECT "em","baseId","contactId","campo","de","para" FROM "CelulaLog" WHERE "porId" = ${id} ORDER BY "em" ASC LIMIT 300000`;
  for (const c of cel) out.push(linhaCsv(["edicao_de_celula", c.em, "editou célula", `base ${c.baseId ?? ""} / contato ${c.contactId}`, c.campo, c.de, c.para, ""]));
  const cre = await prisma.$queryRaw<{ em: Date; contactId: string; acao: string; motivo: string | null; porId: string | null; paraPessoaId: string | null; dePessoaId: string | null }[]>`
    SELECT "em","contactId","acao","motivo","porId","paraPessoaId","dePessoaId" FROM "CreditoLog" WHERE "porId" = ${id} OR "paraPessoaId" = ${id} OR "dePessoaId" = ${id} ORDER BY "em" ASC LIMIT 300000`;
  for (const c of cre) out.push(linhaCsv(["credito", c.em, c.acao, `contato ${c.contactId}`, "", c.dePessoaId === id ? "perdeu" : "", c.paraPessoaId === id ? "recebeu" : "", c.motivo]));
  const ev = await prisma.$queryRaw<{ criadoEm: Date; baseId: string; tipo: string; detalhes: unknown }[]>`
    SELECT "criadoEm","baseId","tipo","detalhes" FROM "BaseEvento" WHERE "usuarioId" = ${id} ORDER BY "criadoEm" ASC LIMIT 100000`;
  for (const e of ev) out.push(linhaCsv(["evento_de_planilha", e.criadoEm, e.tipo, `base ${e.baseId}`, "", "", "", e.detalhes ? JSON.stringify(e.detalhes) : ""]));
  return "﻿" + out.join("\r\n") + "\r\n";
}
