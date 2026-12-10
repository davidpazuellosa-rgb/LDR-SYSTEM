import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/guard";
import { importAlunoABordo } from "@/lib/aluno-a-bordo";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // puxa 8 listas + cria/atualiza a base

// Cria/atualiza a base "Aluno a Bordo" a partir das listas do HubSpot.
export async function POST(req: Request) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;
  const result = await importAlunoABordo();
  await registrarAuditoria({ ...atorDaSessao(session), acao: "integracao.aluno_a_bordo", alvoTipo: "integracao", alvoNome: "Aluno a Bordo", detalhes: { origem: "manual", ok: result.ok, detalhe: result.detail ?? null, resumo: result.resumo ?? null } }, req);
  return NextResponse.json(result);
}
