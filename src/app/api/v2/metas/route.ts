import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/guard";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";
import { listarMetasV2, comProgresso, validarEntrada, salvarMetaV2, apagarMetaV2 } from "@/lib/v2-metas";
import { avisar } from "@/lib/v2-avisos";

export const dynamic = "force-dynamic";

const avisarTodos = (ids: string[], titulo: string, detalhe: string) =>
  Promise.all(ids.map((id) => avisar(id, { tipo: "meta", titulo, detalhe, link: "/v2/minhas-metas" })));

// Admin: todas as metas com o progresso do período atual.
export async function GET() {
  const { deny } = await requireAdmin();
  if (deny) return deny;
  return NextResponse.json({ metas: await comProgresso(await listarMetasV2()) });
}

// Admin: { nome, conta, qtd, periodo, ate?, para, pessoas?, baseId?, estado?, campanha? } (+ id para editar)
export async function POST(req: Request) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;
  const b = await req.json().catch(() => ({}));
  const v = validarEntrada(b || {});
  if (!v.ok) return NextResponse.json({ error: v.erro }, { status: 400 });
  const ator = atorDaSessao(session);
  const editando = typeof b.id === "string" && b.id ? b.id : undefined;
  const r = await salvarMetaV2(v.e, ator.atorId || "", editando);
  await registrarAuditoria({ ...ator, acao: editando ? "meta.editada" : "meta.criada", alvoTipo: "meta", alvoId: r.id, alvoNome: v.e.nome, detalhes: { conta: v.e.conta, qtd: v.e.qtd, periodo: v.e.periodo, ate: v.e.ate, para: v.e.para, pessoas: v.e.pessoas.length, baseId: v.e.baseId, estado: v.e.estado } }, req);
  await avisarTodos(r.afetados, editando ? "Uma meta sua mudou" : "Nova meta para você", v.e.nome);
  return NextResponse.json({ ok: true, id: r.id });
}

// Admin: ?id=… apaga a meta (e as metas por pessoa que ela gerou).
export async function DELETE(req: Request) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "id obrigatório" }, { status: 400 });
  const afetados = await apagarMetaV2(id);
  await registrarAuditoria({ ...atorDaSessao(session), acao: "meta.apagada", alvoTipo: "meta", alvoId: id }, req);
  await avisarTodos(afetados, "Uma meta sua foi removida", "Confira em Minhas metas.");
  return NextResponse.json({ ok: true });
}
