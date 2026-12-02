import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, requireAdmin, requirePermission } from "@/lib/guard";
import { headersPlanilhaNova } from "@/lib/base-columns";
import { arquivarEApagarBase } from "@/lib/lixeira";
import type { Prisma } from "@prisma/client";
import { REGIOES_BRASIL, regiaoCanonica, tipoOrgao } from "@/lib/completude";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";

// Cria/completa um "órgão": gera uma base vazia por região do Brasil ("{Órgão} - {Região}"),
// pulando as regiões que o órgão já cobre (idempotente). Serve tanto para criar um órgão
// novo quanto para completar as regiões faltantes de um órgão que já existe (backfill).
export async function POST(req: Request) {
  const { deny } = await requireUser();
  if (deny) return deny;

  const body = await req.json().catch(() => ({}));
  const nome = String(body?.nome || "").trim();
  const description = body?.description ? String(body.description) : null;
  if (!nome) return NextResponse.json({ error: "Nome do órgão obrigatório" }, { status: 400 });

  // Regiões que esse órgão já cobre — pelo nome das bases existentes...
  const bases = await prisma.base.findMany({ select: { id: true, name: true } });
  const doTipo = bases.filter((b) => tipoOrgao(b.name) === nome);
  const jaTem = new Set<string>();
  for (const b of doTipo) {
    const r = regiaoCanonica(b.name.split(" - ")[1] || "");
    if (r) jaTem.add(r);
  }
  // ...e pelas regiões que aparecem nos contatos desse órgão.
  if (doTipo.length > 0) {
    const contatos = await prisma.contact.findMany({
      where: { baseId: { in: doTipo.map((b) => b.id) }, deletedAt: null },
      select: { regiao: true },
      distinct: ["regiao"],
    });
    for (const c of contatos) {
      const r = regiaoCanonica(c.regiao);
      if (r) jaTem.add(r);
    }
  }

  const faltam = REGIOES_BRASIL.filter((r) => !jaTem.has(r));
  if (faltam.length > 0) {
    await prisma.base.createMany({
      data: faltam.map((r) => ({ name: `${nome} - ${r}`, description, source: "manual", headers: headersPlanilhaNova() as Prisma.InputJsonValue })),
    });
  }

  return NextResponse.json({ ok: true, orgao: nome, criadas: faltam.length, regioes: faltam });
}

// Renomeia um órgão: troca o prefixo "{Órgão} - " de todas as bases dele.
export async function PATCH(req: Request) {
  const { deny } = await requireAdmin();
  if (deny) return deny;
  const body = await req.json().catch(() => ({}));
  const nome = String(body?.nome || "").trim();
  const novo = String(body?.novo || "").trim().slice(0, 120);
  if (!nome || !novo) return NextResponse.json({ error: "Nome obrigatório" }, { status: 400 });
  if (novo.includes(" - ")) return NextResponse.json({ error: 'O nome não pode conter " - ".' }, { status: 400 });

  const bases = (await prisma.base.findMany({ select: { id: true, name: true } })).filter((b) => tipoOrgao(b.name) === nome);
  if (bases.length === 0) return NextResponse.json({ error: "Órgão não encontrado" }, { status: 404 });
  await prisma.$transaction(
    bases.map((b) => {
      const i = b.name.indexOf(" - ");
      const resto = i > 0 ? b.name.slice(i + 3) : b.name;
      return prisma.base.update({ where: { id: b.id }, data: { name: `${novo} - ${resto}` } });
    })
  );
  return NextResponse.json({ ok: true, renomeadas: bases.length });
}

// Apaga um órgão inteiro: todas as bases dele e os contatos delas (definitivo).
export async function DELETE(req: Request) {
  const { session, deny } = await requirePermission("contacts.delete");
  if (deny) return deny;
  const body = await req.json().catch(() => ({}));
  const nome = String(body?.nome || "").trim();
  if (!nome) return NextResponse.json({ error: "Nome obrigatório" }, { status: 400 });

  const ids = (await prisma.base.findMany({ select: { id: true, name: true } }))
    .filter((b) => tipoOrgao(b.name) === nome)
    .map((b) => b.id);
  if (ids.length === 0) return NextResponse.json({ error: "Órgão não encontrado" }, { status: 404 });
  // Cada planilha do órgão vai para a lixeira (restaurável por 30 dias).
  const u = session?.user as { id?: string; name?: string | null; email?: string | null } | undefined;
  for (const baseId of ids) await arquivarEApagarBase(baseId, { id: u?.id, nome: u?.name || u?.email });
  await registrarAuditoria({ ...atorDaSessao(session), acao: "exclusao.orgao", alvoTipo: "orgao", alvoNome: nome, detalhes: { planilhas: ids.length, destino: "lixeira (30 dias)" } }, req);
  return NextResponse.json({ ok: true, apagadas: ids.length });
}
