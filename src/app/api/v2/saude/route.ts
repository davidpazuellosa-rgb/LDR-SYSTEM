import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/guard";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";
import { diagnostico, corrigidasRecentes, previa, resolverEmMassa, desfazerMassa, PROBLEMA, type TipoProblema } from "@/lib/v2-saude";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { deny } = await requireAdmin();
  if (deny) return deny;
  const u = new URL(req.url);
  if (u.searchParams.get("previa")) return NextResponse.json({ itens: (await previa(u.searchParams.get("previa") as TipoProblema, u.searchParams.get("baseId") || "")).slice(0, 200) });
  const [d, corrigidas] = await Promise.all([diagnostico(), corrigidasRecentes()]);
  return NextResponse.json({ ...d, corrigidas });
}

// Admin: { tipo, baseId, acao: "resolver" | "desfazer" } — só nome e espaços têm correção em massa.
export async function POST(req: Request) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;
  const b = await req.json().catch(() => ({}));
  const tipo = String(b?.tipo || "") as TipoProblema, baseId = String(b?.baseId || "");
  if (!PROBLEMA[tipo]?.massa || !baseId) return NextResponse.json({ error: "Este problema não tem correção em massa." }, { status: 400 });
  const ator = atorDaSessao(session);
  const n = b?.acao === "desfazer" ? await desfazerMassa(tipo, baseId, ator.atorId || "") : (await resolverEmMassa(tipo, baseId, ator.atorId || "")).n;
  await registrarAuditoria({ ...ator, acao: "dados.correcao_massa", alvoTipo: "planilha", alvoId: baseId, alvoNome: PROBLEMA[tipo].titulo, detalhes: { tipo, acao: b?.acao === "desfazer" ? "desfazer" : "resolver", celulas: n } }, req);
  return NextResponse.json({ ok: true, n });
}
