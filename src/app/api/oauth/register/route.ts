import { NextResponse } from "next/server";
import { registrarCliente, redirectValido } from "@/lib/mcp-oauth";
import { ipDe } from "@/lib/login-limite";

// Limite de cadastros (aberto ao mundo): 10 por hora por endereço e 100 por hora no total.
const g = globalThis as unknown as { __ldrRegOauth?: Map<string, { n: number; ini: number }> };
const usos = (g.__ldrRegOauth ??= new Map());
function liberado(chave: string, max: number) {
  const agora = Date.now(), r = usos.get(chave);
  if (!r || agora - r.ini > 3600000) { usos.set(chave, { n: 1, ini: agora }); return true; }
  return ++r.n <= max;
}

export const dynamic = "force-dynamic";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Allow-Methods": "POST, OPTIONS" };

// Registro dinâmico de cliente (RFC 7591): a IA se cadastra sozinha. Cliente público (sem segredo, com PKCE).
export async function POST(req: Request) {
  if (!liberado(`ip:${ipDe(req)}`, 10) || !liberado("todos", 100)) return NextResponse.json({ error: "slow_down", error_description: "Muitos cadastros seguidos. Tente de novo mais tarde." }, { status: 429, headers: CORS });
  const b = await req.json().catch(() => ({}));
  const uris = (Array.isArray(b?.redirect_uris) ? b.redirect_uris : []).map(String).slice(0, 10);
  if (!uris.length || !uris.every(redirectValido)) return NextResponse.json({ error: "invalid_redirect_uri", error_description: "Endereço de retorno precisa ser https." }, { status: 400, headers: CORS });
  const nome = String(b?.client_name || "IA").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40) || "IA";
  const { id } = await registrarCliente(nome, uris);
  return NextResponse.json({ client_id: id, client_name: nome, redirect_uris: uris, grant_types: ["authorization_code"], response_types: ["code"], token_endpoint_auth_method: "none", client_id_issued_at: Math.floor(Date.now() / 1000) }, { status: 201, headers: CORS });
}
export function OPTIONS() { return new NextResponse(null, { status: 204, headers: CORS }); }
