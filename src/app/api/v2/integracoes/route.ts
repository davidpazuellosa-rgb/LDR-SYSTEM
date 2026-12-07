import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/guard";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";
import { integracoesDaEmpresa } from "@/lib/v2-integracoes";
import { syncFromCrm } from "@/lib/crm-sync";
import { importAlunoABordo } from "@/lib/aluno-a-bordo";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET() {
  const { deny } = await requireAdmin();
  if (deny) return deny;
  return NextResponse.json({ integracoes: await integracoesDaEmpresa() });
}

// Admin: { id: "hub" | "aab" } → sincroniza agora (o mesmo que o horário agendado faz).
export async function POST(req: Request) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;
  const b = await req.json().catch(() => ({}));
  const ator = atorDaSessao(session);
  if (b?.id === "hub") {
    const r = await syncFromCrm({ force: true });
    await registrarAuditoria({ ...ator, acao: "integracao.hubspot", alvoTipo: "integracao", alvoNome: "Cidade na Mão", detalhes: { origem: "manual", ok: r.ok, detalhe: r.detail ?? null } }, req);
    return NextResponse.json({ ok: r.ok, detalhe: r.detail ?? null }, { status: r.ok ? 200 : 500 });
  }
  if (b?.id === "aab") {
    const r = await importAlunoABordo();
    await registrarAuditoria({ ...ator, acao: "integracao.aluno_a_bordo", alvoTipo: "integracao", alvoNome: "Aluno a Bordo", detalhes: { origem: "manual", ok: r.ok, detalhe: r.detail ?? null, resumo: r.resumo ?? null } }, req);
    return NextResponse.json({ ok: r.ok, detalhe: r.detail ?? null }, { status: r.ok ? 200 : 500 });
  }
  return NextResponse.json({ error: "Integração inválida." }, { status: 400 });
}
