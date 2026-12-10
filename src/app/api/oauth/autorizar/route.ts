import { NextResponse } from "next/server";
import { requireUser } from "@/lib/guard";
import { cliente, criarCodigo, validadeEmDias } from "@/lib/mcp-oauth";
import { ESCOPOS, escoposDoCargo, type Escopo } from "@/lib/mcp";

export const dynamic = "force-dynamic";

// A pessoa (logada) autorizou: { client_id, redirect_uri, code_challenge, state, escopos, validade } → endereço de volta com o código.
export async function POST(req: Request) {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  const b = await req.json().catch(() => ({}));
  const cli = await cliente(String(b?.client_id || ""));
  const redirect = String(b?.redirect_uri || "");
  if (!cli || !cli.redirectUris.includes(redirect)) return NextResponse.json({ error: "Conector desconhecido ou endereço de retorno diferente do cadastrado." }, { status: 400 });
  const cargo = (session?.user as { role?: string } | undefined)?.role || "";
  const escopos = escoposDoCargo((Array.isArray(b?.escopos) ? b.escopos : []).filter((e: unknown): e is Escopo => ESCOPOS.some(([k]) => k === e)), cargo);
  if (!escopos.length || !b?.code_challenge) return NextResponse.json({ error: "Escolha pelo menos uma permissão." }, { status: 400 });
  const userId = (session?.user as { id?: string } | undefined)?.id || "";
  const codigo = await criarCodigo({ clienteId: cli.id, userId, redirectUri: redirect, challenge: String(b.code_challenge), escopos, dias: validadeEmDias(String(b?.validade || "90")) });
  const u = new URL(redirect);
  u.searchParams.set("code", codigo);
  if (b?.state) u.searchParams.set("state", String(b.state));
  return NextResponse.json({ url: u.toString() });
}
