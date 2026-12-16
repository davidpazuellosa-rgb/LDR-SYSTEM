import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/guard";
import { ensureBaseEventoTable, type EventoSnapshot } from "@/lib/base-eventos";

// Desfaz uma ação grande da base (import_merge | import_replace) usando o snapshot
// guardado no evento. Idempotente: um evento já desfeito não é desfeito de novo.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { deny } = await requirePermission("data.import");
  if (deny) return deny;

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const eventoId = String(body?.eventoId || "").trim();
  if (!eventoId) return NextResponse.json({ error: "eventoId obrigatório" }, { status: 400 });

  await ensureBaseEventoTable();
  const evento = await prisma.baseEvento.findUnique({ where: { id: eventoId } });
  if (!evento || evento.baseId !== id) {
    return NextResponse.json({ error: "Evento não encontrado" }, { status: 404 });
  }
  if (evento.desfeitoEm) {
    return NextResponse.json({ error: "Essa ação já foi desfeita." }, { status: 409 });
  }

  const snap = evento.snapshot as unknown as EventoSnapshot | null;
  if (!snap) return NextResponse.json({ error: "Sem dados para desfazer." }, { status: 400 });

  let restored: { contactId: string; data: Record<string, string | null> } | null = null;
  let pulados = 0;
  // O que foi editado DEPOIS da ação (histórico de células): desfazer nunca passa por cima disso.
  const editadoDepois = async (ids: string[]) =>
    ids.length
      ? await prisma.$queryRaw<{ contactId: string; campo: string }[]>`SELECT DISTINCT "contactId", "campo" FROM "CelulaLog" WHERE "contactId" IN (${Prisma.join(ids)}) AND "em" > ${evento.criadoEm}`
      : [];

  if (snap.kind === "replace") {
    // Se a equipe já trabalhou nas linhas importadas, desfazer apagaria esse trabalho: recusa.
    const mexidas = new Set((await editadoDepois(snap.createdIds)).map((r) => r.contactId));
    if (mexidas.size > 0) {
      return NextResponse.json({ error: `Não dá para desfazer: ${mexidas.size} ${mexidas.size === 1 ? "linha importada já foi editada" : "linhas importadas já foram editadas"} pela equipe depois da importação. Desfazer apagaria esse trabalho.` }, { status: 409 });
    }
    // Restaura os contatos antigos, remove os importados e volta os rótulos de coluna.
    if (snap.deletedIds.length > 0) {
      await prisma.contact.updateMany({ where: { id: { in: snap.deletedIds } }, data: { deletedAt: null } });
    }
    if (snap.createdIds.length > 0) {
      await prisma.contact.updateMany({ where: { id: { in: snap.createdIds } }, data: { deletedAt: new Date() } });
    }
    await prisma.base.update({
      where: { id },
      data: { headers: (snap.oldHeaders ?? {}) as Prisma.InputJsonValue, source: "import" },
    });
  } else if (snap.kind === "merge") {
    // Remove só as linhas criadas que ninguém editou, e limpa só os campos preenchidos pela
    // importação que ninguém mexeu depois.
    const mexidasCriadas = new Set((await editadoDepois(snap.createdIds)).map((r) => r.contactId));
    const criadasLivres = snap.createdIds.filter((c) => !mexidasCriadas.has(c));
    pulados += snap.createdIds.length - criadasLivres.length;
    if (criadasLivres.length > 0) {
      await prisma.contact.updateMany({ where: { id: { in: criadasLivres } }, data: { deletedAt: new Date() } });
    }
    const campoMexido = new Set((await editadoDepois(snap.fills.map((f) => f.contactId))).map((r) => `${r.contactId}|${r.campo}`));
    const limpar = snap.fills
      .map((f) => ({ contactId: f.contactId, fields: f.fields.filter((field) => !campoMexido.has(`${f.contactId}|${field}`)) }))
      .filter((f) => f.fields.length > 0);
    pulados += snap.fills.reduce((n, f) => n + f.fields.length, 0) - limpar.reduce((n, f) => n + f.fields.length, 0);
    if (limpar.length > 0) {
      await prisma.$transaction(
        limpar.map((f) => prisma.contact.update({ where: { id: f.contactId }, data: Object.fromEntries(f.fields.map((field) => [field, null])) }))
      );
    }
  } else if (snap.kind === "cell_edit") {
    // Volta cada campo ao valor anterior SÓ se ainda está com o valor daquela edição.
    const det = (evento.detalhes ?? {}) as { campos?: { campo: string; para: string | null }[] };
    const paraDe = new Map((det.campos ?? []).map((c) => [c.campo, c.para ?? ""]));
    const atual = (await prisma.contact.findUnique({ where: { id: snap.contactId } })) as unknown as Record<string, string | null> | null;
    if (!atual) return NextResponse.json({ error: "Linha não encontrada." }, { status: 404 });
    const voltam = snap.fields.filter((f) => !paraDe.has(f.campo) || (atual[f.campo] ?? "") === paraDe.get(f.campo));
    pulados += snap.fields.length - voltam.length;
    if (voltam.length === 0) {
      return NextResponse.json({ error: "Não dá para desfazer: essa célula já foi alterada de novo depois." }, { status: 409 });
    }
    const data = Object.fromEntries(voltam.map((f) => [f.campo, f.oldValue]));
    await prisma.contact.update({ where: { id: snap.contactId }, data: { ...data } });
    restored = { contactId: snap.contactId, data };
  } else {
    return NextResponse.json({ error: "Tipo de ação não reversível." }, { status: 400 });
  }

  await prisma.baseEvento.update({ where: { id: eventoId }, data: { desfeitoEm: new Date() } });

  return NextResponse.json({ ok: true, restored, pulados });
}
