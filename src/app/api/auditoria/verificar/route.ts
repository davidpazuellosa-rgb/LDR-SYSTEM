import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/guard";
import { verificacaoCompleta } from "@/lib/auditoria-arquivo";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// "Verificar integridade": percorre a cadeia e os arquivos mensais e diz onde quebrou (se quebrou).
export async function POST(req: Request) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;
  const v = await verificacaoCompleta();
  await registrarAuditoria({ ...atorDaSessao(session), acao: "sistema.auditoria_verificada", detalhes: { ok: v.ok, registros: v.cadeia.total, quebrouEmSeq: v.cadeia.quebrouEmSeq, problemas: v.arquivos.problemas, manual: true } }, req);
  return NextResponse.json(v, { headers: { "Cache-Control": "no-store" } });
}
