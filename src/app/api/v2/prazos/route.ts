import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, requireAdmin } from "@/lib/guard";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";
import { listarPrazos, criarPrazo, prazoPorId, marcarPrazo, apagarPrazo, DATA_OK } from "@/lib/v2-prazos";
import { avisar } from "@/lib/v2-avisos";

export const dynamic = "force-dynamic";

const meDe = (s: unknown) => { const u = (s as { user?: { id?: string | null; name?: string | null; email?: string | null } } | null)?.user; return { id: u?.id || "", nome: u?.name || u?.email || "Você" }; };

// Prazos visíveis para quem pede (LDR: os seus e os da equipe; admin: todos).
export async function GET() {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  return NextResponse.json({ prazos: await listarPrazos(meDe(session), session?.user?.role === "admin") });
}

// Admin: { titulo, ate: "AAAA-MM-DD", responsavelId: id|null (equipe), baseId?: id|null }
export async function POST(req: Request) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;
  const b = await req.json().catch(() => ({}));
  const titulo = String(b?.titulo || "").trim().slice(0, 120);
  const ate = String(b?.ate || "");
  if (!titulo || !DATA_OK.test(ate)) return NextResponse.json({ error: "Dê um nome e uma data." }, { status: 400 });
  const responsavelId = b?.responsavelId ? String(b.responsavelId) : null;
  const baseId = b?.baseId ? String(b.baseId) : null;
  if (responsavelId && !(await prisma.user.findUnique({ where: { id: responsavelId }, select: { id: true } }))) return NextResponse.json({ error: "Pessoa não encontrada." }, { status: 400 });
  if (baseId && !(await prisma.base.findUnique({ where: { id: baseId }, select: { id: true } }))) return NextResponse.json({ error: "Planilha não encontrada." }, { status: 400 });
  const id = await criarPrazo({ titulo, ate, responsavelId, baseId, porId: meDe(session).id });
  await registrarAuditoria({ ...atorDaSessao(session), acao: "prazo.criado", alvoTipo: "prazo", alvoId: id, alvoNome: titulo, detalhes: { ate, responsavelId, baseId } }, req);
  const [a, m, d] = ate.split("-");
  if (responsavelId) await avisar(responsavelId, { tipo: "prazo", titulo: "Novo prazo para você", detalhe: `${titulo} · até ${d}/${m}/${a}`, link: "/v2/prazos" });
  return NextResponse.json({ ok: true, id });
}

// { id, feito } → concluir ou reabrir. Quem pode: o admin, o responsável, ou qualquer um num prazo da equipe.
export async function PATCH(req: Request) {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  const b = await req.json().catch(() => ({}));
  const p = await prazoPorId(String(b?.id || ""));
  if (!p) return NextResponse.json({ error: "Prazo não encontrado." }, { status: 404 });
  const me = meDe(session), admin = session?.user?.role === "admin";
  if (!admin && p.responsavelId && p.responsavelId !== me.id) return NextResponse.json({ error: "Este prazo é de outra pessoa." }, { status: 403 });
  await marcarPrazo(p.id, !!b?.feito);
  await registrarAuditoria({ ...atorDaSessao(session), acao: b?.feito ? "prazo.concluido" : "prazo.reaberto", alvoTipo: "prazo", alvoId: p.id, alvoNome: p.titulo }, req);
  return NextResponse.json({ ok: true });
}

// Admin: ?id=… apaga o prazo.
export async function DELETE(req: Request) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;
  const p = await prazoPorId(new URL(req.url).searchParams.get("id") || "");
  if (!p) return NextResponse.json({ error: "Prazo não encontrado." }, { status: 404 });
  await apagarPrazo(p.id);
  await registrarAuditoria({ ...atorDaSessao(session), acao: "prazo.apagado", alvoTipo: "prazo", alvoId: p.id, alvoNome: p.titulo }, req);
  return NextResponse.json({ ok: true });
}
