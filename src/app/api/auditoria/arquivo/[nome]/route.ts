import fs from "node:fs";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/guard";
import { caminhoDoArquivo } from "@/lib/auditoria-arquivo";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";

export const dynamic = "force-dynamic";

// Baixa um arquivo mensal compactado. Só aceita nome que consta na tabela de controle.
export async function GET(req: Request, { params }: { params: Promise<{ nome: string }> }) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;
  const { nome } = await params;
  const caminho = await caminhoDoArquivo(nome);
  if (!caminho) return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });
  await registrarAuditoria({ ...atorDaSessao(session), acao: "auditoria.exportacao", alvoTipo: "arquivo_mensal", alvoNome: nome }, req);
  return new NextResponse(fs.readFileSync(caminho), { headers: { "Content-Type": "application/gzip", "Content-Disposition": `attachment; filename="${nome}"`, "Cache-Control": "no-store" } });
}
