import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/guard";
import { restaurarBase, apagarDefinitivo } from "@/lib/lixeira";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Restaura uma planilha da lixeira (mesma permissão de apagar).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, deny } = await requirePermission("contacts.delete");
  if (deny) return deny;
  const { id } = await params;
  const r = await restaurarBase(id);
  if (!r.ok) return NextResponse.json({ error: r.erro }, { status: 409 });
  await registrarAuditoria({ ...atorDaSessao(session), acao: "restauracao", alvoTipo: "planilha", alvoId: r.baseId, detalhes: { lixeiraId: id } }, req);
  return NextResponse.json({ ok: true, baseId: r.baseId });
}

// Apaga DE VEZ um item da lixeira.
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, deny } = await requirePermission("contacts.delete");
  if (deny) return deny;
  const { id } = await params;
  await apagarDefinitivo(id);
  await registrarAuditoria({ ...atorDaSessao(session), acao: "exclusao.definitiva", alvoTipo: "planilha", alvoId: id, detalhes: { origem: "lixeira" } }, req);
  return NextResponse.json({ ok: true });
}
