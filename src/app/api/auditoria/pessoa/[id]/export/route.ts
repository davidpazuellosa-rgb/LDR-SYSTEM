import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/guard";
import { csvDaPessoa } from "@/lib/auditoria-pessoa";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;
  const { id } = await params;
  const csv = await csvDaPessoa(id);
  await registrarAuditoria({ ...atorDaSessao(session), acao: "auditoria.exportacao", alvoTipo: "usuario", alvoId: id, detalhes: { relatorio: "tudo que a pessoa fez" } }, req);
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="pessoa-${id}.csv"`, "Cache-Control": "no-store" } });
}
