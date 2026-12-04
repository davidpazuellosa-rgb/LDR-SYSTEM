import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/guard";
import { isAdmin } from "@/lib/permissions";

export const dynamic = "force-dynamic";

// Busca da barra da V2 (Ctrl+K): planilhas, cidades e — para o administrador — pessoas.
// As páginas do menu são filtradas no navegador; aqui só o que vem do banco. Poucos resultados
// por grupo: a busca serve para pular até algo, não para listar tudo.
export async function GET(req: Request) {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  const q = (new URL(req.url).searchParams.get("q") || "").trim().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ bases: [], cidades: [], pessoas: [] });

  const admin = isAdmin(session?.user?.role ?? undefined);
  const [bases, contatos, pessoas] = await Promise.all([
    prisma.base.findMany({
      where: { name: { contains: q, mode: "insensitive" } },
      select: { id: true, name: true, _count: { select: { contacts: true } } },
      orderBy: { name: "asc" },
      take: 5,
    }),
    prisma.contact.findMany({
      where: { deletedAt: null, cidade: { contains: q, mode: "insensitive" } },
      select: { id: true, cidade: true, estado: true, baseId: true, base: { select: { name: true } } },
      orderBy: { cidade: "asc" },
      take: 6,
    }),
    admin
      ? prisma.user.findMany({
          where: { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }], NOT: { role: "desativado" } },
          select: { id: true, name: true, email: true, role: true },
          orderBy: { name: "asc" },
          take: 5,
        })
      : Promise.resolve([]),
  ]);

  return NextResponse.json({
    bases: bases.map((b) => ({ id: b.id, titulo: b.name, detalhe: `${b._count.contacts} linhas` })),
    cidades: contatos.map((c) => ({ id: c.id, baseId: c.baseId, titulo: [c.cidade, c.estado].filter(Boolean).join(" · "), detalhe: c.base?.name || "" })),
    pessoas: pessoas.map((p) => ({ id: p.id, titulo: p.name || p.email, detalhe: p.email })),
  });
}
