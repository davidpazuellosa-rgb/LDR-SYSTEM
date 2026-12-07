import { NextResponse } from "next/server";
import { trocarCodigo } from "@/lib/mcp-oauth";
import { registrarAuditoria } from "@/lib/auditoria-geral";

export const dynamic = "force-dynamic";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const falha = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: { ...CORS, "Cache-Control": "no-store" } });

// Troca o código de autorização (com PKCE) pela chave do MCP.
export async function POST(req: Request) {
  const tipo = req.headers.get("content-type") || "";
  const f: Record<string, string> = tipo.includes("application/json") ? await req.json().catch(() => ({})) : Object.fromEntries(new URLSearchParams(await req.text()));
  if (f.grant_type !== "authorization_code") return falha("unsupported_grant_type");
  if (!f.code || !f.client_id || !f.redirect_uri || !f.code_verifier) return falha("invalid_request");
  const r = await trocarCodigo({ codigo: f.code, clienteId: f.client_id, redirectUri: f.redirect_uri, verificador: f.code_verifier });
  if (!r.ok) return falha(r.erro);
  await registrarAuditoria({ acao: "mcp.chave_criada", atorId: r.userId, alvoTipo: "mcp", alvoNome: r.ia, detalhes: { escopos: r.escopos, dias: r.dias, via: "oauth" } }, req);
  return NextResponse.json({ access_token: r.chave, token_type: "Bearer", expires_in: r.dias * 86400, scope: r.escopos.join(" ") }, { headers: { ...CORS, "Cache-Control": "no-store", Pragma: "no-cache" } });
}
export function OPTIONS() { return new NextResponse(null, { status: 204, headers: CORS }); }
