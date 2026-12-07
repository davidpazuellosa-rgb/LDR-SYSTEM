import { NextResponse } from "next/server";
import { metadadosRecurso, origemPublica } from "@/lib/mcp-oauth";

export const dynamic = "force-dynamic";

// Metadados do recurso protegido (RFC 9728): /.well-known/oauth-protected-resource e …/api/mcp.
export function GET(req: Request) {
  return NextResponse.json(metadadosRecurso(origemPublica(req)), { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "max-age=3600" } });
}
