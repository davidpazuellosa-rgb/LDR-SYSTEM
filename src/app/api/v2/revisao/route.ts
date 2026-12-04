import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/guard";
import { revisarLinha, revisadaEm, conferirVez } from "@/lib/v2-areas";

export const dynamic = "force-dynamic";

// GET ?contactId=… → quando a linha foi revisada pela última vez.
export async function GET(req: Request) {
  const { deny } = await requireUser();
  if (deny) return deny;
  const id = new URL(req.url).searchParams.get("contactId") || "";
  return NextResponse.json({ revisadoEm: id ? await revisadaEm(id) : null });
}

// POST { contactId } → "Confirmar linha": a pessoa conferiu os dados (mesmo sem mudar nada).
export async function POST(req: Request) {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  const b = await req.json().catch(() => ({}));
  const id = String(b?.contactId || "");
  const linha = id ? await prisma.contact.findUnique({ where: { id }, select: { deletedAt: true } }) : null;
  if (!linha || linha.deletedAt) return NextResponse.json({ error: "Linha não encontrada." }, { status: 404 });
  await revisarLinha(id, session?.user?.id || null);
  await conferirVez();
  return NextResponse.json({ revisadoEm: await revisadaEm(id) });
}
