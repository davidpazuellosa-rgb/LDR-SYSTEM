import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/guard";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";

// Restaura um contato excluído (desfazer da exclusão): limpa o deletedAt.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, deny } = await requirePermission("contacts.delete");
  if (deny) return deny;

  const { id } = await params;
  const contact = await prisma.contact.update({ where: { id }, data: { deletedAt: null } });
  await registrarAuditoria({ ...atorDaSessao(session), acao: "restauracao", alvoTipo: "contato", alvoId: id, alvoNome: contact.cidade, detalhes: { planilhaId: contact.baseId } }, req);
  return NextResponse.json(contact);
}
