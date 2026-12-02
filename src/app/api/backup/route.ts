import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/guard";
import { statusBackup, runBackup } from "@/lib/backup";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Status do backup automático (admin) — para exibir em Configurações.
export async function GET() {
  const { deny } = await requireAdmin();
  if (deny) return deny;
  return NextResponse.json(await statusBackup());
}

// Dispara um backup manual agora (admin) — útil para testar a configuração.
export async function POST(req: Request) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;
  const result = await runBackup();
  await registrarAuditoria({ ...atorDaSessao(session), acao: "backup.gerado", alvoTipo: "backup", detalhes: { origem: "manual", ok: result.ok } }, req);
  return NextResponse.json(result);
}
