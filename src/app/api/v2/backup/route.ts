import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/guard";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";
import { fazerBackup, ultimasExecucoes, configDrive, DIAS_GUARDA } from "@/lib/drive-backup";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Admin: situação do backup no Drive (configurado?, últimas execuções).
export async function GET() {
  const { deny } = await requireAdmin();
  if (deny) return deny;
  const cfg = configDrive();
  return NextResponse.json({ configurado: !!cfg, conta: cfg?.sa.client_email ?? null, guarda: DIAS_GUARDA, execucoes: await ultimasExecucoes(10) });
}

// Admin: "Fazer backup agora".
export async function POST(req: Request) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;
  const ator = atorDaSessao(session);
  const r = await fazerBackup("manual", ator.atorId);
  await registrarAuditoria({ ...ator, acao: "backup.gerado", alvoTipo: "backup", alvoNome: r.arquivo, detalhes: { ok: r.ok, planilhas: r.planilhas, linhas: r.linhas, bytes: r.bytes, erro: r.erro, origem: "manual" } }, req);
  return NextResponse.json(r, { status: r.ok ? 200 : 500 });
}
