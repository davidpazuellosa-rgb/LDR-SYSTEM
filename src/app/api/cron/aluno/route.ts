import { NextResponse } from "next/server";
import { importAlunoABordo } from "@/lib/aluno-a-bordo";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Cron próprio do Aluno a Bordo — cria/atualiza a base a partir das listas do HubSpot.
// Separado do /api/cron/sync pra cada job ter seu orçamento de tempo (Hobby = 60s).
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const result = await importAlunoABordo();
  await registrarAuditoria({ atorNome: "Sistema (agendado)", atorCargo: "sistema", acao: "integracao.aluno_a_bordo", alvoTipo: "integracao", alvoNome: "Aluno a Bordo", detalhes: { origem: "agendada", ok: result.ok, detalhe: result.detail ?? null, resumo: result.resumo ?? null } }, req);
  return NextResponse.json(result);
}
