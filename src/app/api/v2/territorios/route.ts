import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/guard";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";
import { dadosTerritorios, tirarEstado } from "@/lib/v2-territorios";
import { avisar } from "@/lib/v2-avisos";

export const dynamic = "force-dynamic";

export async function GET() {
  const { deny } = await requireAdmin();
  if (deny) return deny;
  return NextResponse.json(await dadosTerritorios());
}

// Admin: { userId, uf } → tira o estado da pessoa (apaga as metas só dela naquele estado).
export async function DELETE(req: Request) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;
  const b = await req.json().catch(() => ({}));
  const userId = String(b?.userId || ""), uf = String(b?.uf || "");
  const p = (await dadosTerritorios()).pessoas.find((x) => x.id === userId);
  const ids = p?.removiveis[uf] || [];
  if (!ids.length) return NextResponse.json({ error: "Este estado vem de uma meta da planilha toda ou com mais pessoas. Edite em Metas." }, { status: 409 });
  await tirarEstado(ids);
  await registrarAuditoria({ ...atorDaSessao(session), acao: "meta.apagada", alvoTipo: "territorio", alvoId: userId, alvoNome: uf, detalhes: { metas: ids.length } }, req);
  await avisar(userId, { tipo: "meta", titulo: `${uf} saiu do seu território`, detalhe: "Confira em Minhas metas.", link: "/v2/minhas-metas" });
  return NextResponse.json({ ok: true });
}
