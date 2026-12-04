import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/guard";
import { CARGO_DESATIVADO } from "@/lib/auditoria-geral";
import { notasDaLinha, criarNota, apagarNota, mencoesNoTexto, MAX_NOTA } from "@/lib/v2-notas";
import { avisar } from "@/lib/v2-avisos";

export const dynamic = "force-dynamic";

async function pessoasAtivas() {
  const us = await prisma.user.findMany({ where: { NOT: { role: CARGO_DESATIVADO } }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } });
  return us.map((u) => ({ id: u.id, nome: u.name || u.email }));
}

// GET ?contactId=…  → notas da linha + pessoas que podem ser mencionadas.
export async function GET(req: Request) {
  const { deny } = await requireUser();
  if (deny) return deny;
  const contactId = new URL(req.url).searchParams.get("contactId") || "";
  if (!contactId) return NextResponse.json({ error: "contactId obrigatório" }, { status: 400 });
  const [notas, pessoas] = await Promise.all([notasDaLinha(contactId), pessoasAtivas()]);
  return NextResponse.json({ notas, pessoas });
}

// POST { contactId, texto } → cria a nota; cada @Nome de pessoa ativa vira aviso no sino dela.
export async function POST(req: Request) {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  const me = session?.user as { id?: string; name?: string | null; email?: string | null };
  const body = await req.json().catch(() => ({}));
  const contactId = String(body?.contactId || "");
  const texto = String(body?.texto || "").trim().slice(0, MAX_NOTA);
  if (!contactId || !texto) return NextResponse.json({ error: "Escreva a nota." }, { status: 400 });
  const linha = await prisma.contact.findUnique({ where: { id: contactId }, select: { baseId: true, cidade: true, estado: true, deletedAt: true } });
  if (!linha || linha.deletedAt) return NextResponse.json({ error: "Linha não encontrada." }, { status: 404 });

  const pessoas = await pessoasAtivas();
  const mencoes = mencoesNoTexto(texto, pessoas).filter((id) => id !== me.id);
  const autorNome = me.name || me.email || "Alguém";
  await criarNota({ baseId: linha.baseId, contactId, autorId: me.id || "", autorNome, texto, mencoes });
  const onde = [linha.cidade, linha.estado].filter(Boolean).join(" · ") || "uma linha";
  for (const id of mencoes) {
    await avisar(id, { tipo: "mencao", titulo: `${autorNome} marcou você em ${onde}`, detalhe: texto.length > 140 ? texto.slice(0, 140) + "…" : texto, link: `/v2/bases/${linha.baseId}` });
  }
  return NextResponse.json({ notas: await notasDaLinha(contactId) });
}

// DELETE ?id=…  → apaga a própria nota.
export async function DELETE(req: Request) {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  const id = new URL(req.url).searchParams.get("id") || "";
  const ok = await apagarNota(id, session?.user?.id || "");
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Só quem escreveu pode apagar." }, { status: 403 });
}
