import { NextResponse } from "next/server";
import { metadadosAutorizacao, origemPublica } from "@/lib/mcp-oauth";

export const dynamic = "force-dynamic";

// Metadados do servidor de autorização (RFC 8414) — usado pelas IAs para achar login e token.
export function GET(req: Request) {
  return NextResponse.json(metadadosAutorizacao(origemPublica(req)), { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "max-age=3600" } });
}
