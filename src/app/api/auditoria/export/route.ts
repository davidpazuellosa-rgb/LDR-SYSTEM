import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/guard";
import { csvDeAuditoria, lerFiltro } from "@/lib/auditoria-consulta";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;
  const url = new URL(req.url);
  const filtro = lerFiltro(Object.fromEntries(url.searchParams));
  const csv = await csvDeAuditoria(filtro);
  await registrarAuditoria({ ...atorDaSessao(session), acao: "auditoria.exportacao", alvoTipo: "auditoria", detalhes: { filtro } }, req);
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="auditoria-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" } });
}
