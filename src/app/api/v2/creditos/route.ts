import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/guard";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";
import { listarCasos, decidir } from "@/lib/v2-creditos";
import { avisar } from "@/lib/v2-avisos";

export const dynamic = "force-dynamic";

export async function GET() {
  const { deny } = await requireAdmin();
  if (deny) return deny;
  return NextResponse.json({ casos: await listarCasos() });
}

// Admin: { id, acao: "manter"|"remover"|"reatribuir"|"desfazer", paraId? }
export async function POST(req: Request) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;
  const b = await req.json().catch(() => ({}));
  const acao = ["manter", "remover", "reatribuir", "desfazer"].includes(b?.acao) ? (b.acao as "manter" | "remover" | "reatribuir" | "desfazer") : null;
  if (!acao) return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  const caso = (await listarCasos()).find((c) => c.id === String(b?.id || ""));
  if (!caso) return NextResponse.json({ error: "Caso não encontrado." }, { status: 404 });
  const paraId = acao === "reatribuir" ? String(b?.paraId || "") : null;
  if (acao === "reatribuir" && (!paraId || paraId === caso.pessoaId || !(await prisma.user.findUnique({ where: { id: paraId }, select: { id: true } })))) return NextResponse.json({ error: "Escolha outra pessoa para receber o crédito." }, { status: 400 });
  const ator = atorDaSessao(session);
  const n = await decidir(caso, acao, ator.atorId || "", paraId);
  await registrarAuditoria({ ...ator, acao: "credito.caso", alvoTipo: "usuario", alvoId: caso.pessoaId, alvoNome: caso.pessoa, detalhes: { caso: caso.sinal, dia: caso.dia, decisao: acao, linhas: n, paraId } }, req);
  if (acao === "remover" && n) await avisar(caso.pessoaId, { tipo: "credito", titulo: `${n} ${n === 1 ? "crédito removido" : "créditos removidos"} na revisão`, detalhe: `Dia ${caso.dia.split("-").reverse().join("/")}`, link: "/v2/rendimento" });
  if (acao === "reatribuir" && n && paraId) await avisar(paraId, { tipo: "credito", titulo: `Você recebeu ${n} ${n === 1 ? "crédito" : "créditos"} na revisão`, detalhe: `Antes de ${caso.pessoa}`, link: "/v2/rendimento" });
  return NextResponse.json({ ok: true, linhas: n });
}
