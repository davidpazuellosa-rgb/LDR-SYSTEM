import { NextResponse } from "next/server";
import { fazerBackup } from "@/lib/drive-backup";
import { registrarAuditoria } from "@/lib/auditoria-geral";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Backup diário das planilhas no Drive (chamado pelo cron do VPS da Amazônia). Protegido pelo CRON_SECRET.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return new NextResponse("Unauthorized", { status: 401 });
  const r = await fazerBackup("agendado", null);
  await registrarAuditoria({ acao: "backup.gerado", atorNome: "Sistema", alvoTipo: "backup", alvoNome: r.arquivo, detalhes: { ok: r.ok, planilhas: r.planilhas, linhas: r.linhas, bytes: r.bytes, erro: r.erro, origem: "agendado" } }, req);
  return NextResponse.json(r, { status: r.ok ? 200 : 500 });
}
