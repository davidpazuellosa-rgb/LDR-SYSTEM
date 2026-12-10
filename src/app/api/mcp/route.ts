import { NextResponse } from "next/server";
import { registrarAuditoria } from "@/lib/auditoria-geral";
import { autenticar, marcarUso, ferramentasDo } from "@/lib/mcp";
import { responder, type Rpc } from "@/lib/mcp-protocolo";
import { origemPublica } from "@/lib/mcp-oauth";

export const dynamic = "force-dynamic";

// Servidor MCP do LDR Hub. A IA da pessoa manda "Authorization: Bearer ldr_…".
// Limite simples: 60 chamadas por minuto por chave.
const janela = new Map<string, { ini: number; n: number }>();
function dentroDoLimite(id: string) {
  const agora = Date.now(), j = janela.get(id);
  if (!j || agora - j.ini > 60000) { janela.set(id, { ini: agora, n: 1 }); return true; }
  return ++j.n <= 60;
}
const semChave = (req: Request) => NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Chave inválida, vencida ou revogada. Conecte de novo ou gere outra em Configurações › Integrações no LDR Hub." } }, { status: 401, headers: { "WWW-Authenticate": `Bearer realm="LDR Hub", resource_metadata="${origemPublica(req)}${process.env.NEXT_PUBLIC_BASE_PATH || ""}/.well-known/oauth-protected-resource/api/mcp"` } });

export async function POST(req: Request) {
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || null;
  const acesso = await autenticar(bearer);
  if (!acesso) return semChave(req);
  if (!dentroDoLimite(acesso.chave.id)) return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32002, message: "Muitas chamadas seguidas. Espere um minuto." } }, { status: 429 });
  const corpo = await req.json().catch(() => null);
  if (!corpo) return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido" } }, { status: 400 });
  const ferramentas = ferramentasDo(acesso.chave.escopos).map((f) => ({ ...f, rodar: (args: Record<string, unknown>) => f.rodar(acesso.user, args) }));
  const aoUsar = async (nome: string, ok: boolean) => {
    await marcarUso(acesso.chave.id);
    await registrarAuditoria({ acao: "mcp.uso", atorId: acesso.user.id, atorNome: acesso.user.nome, atorCargo: acesso.user.role, alvoTipo: "mcp", alvoId: acesso.chave.id, alvoNome: nome, detalhes: { ia: acesso.chave.ia, ok } }, req);
  };
  const lista: Rpc[] = Array.isArray(corpo) ? corpo : [corpo];
  const respostas = (await Promise.all(lista.map((m) => responder(m, ferramentas, aoUsar)))).filter(Boolean);
  if (!respostas.length) return new NextResponse(null, { status: 202 });
  return NextResponse.json(Array.isArray(corpo) ? respostas : respostas[0], { headers: { "Cache-Control": "no-store" } });
}

// Sem fluxo contínuo (SSE) neste servidor: a IA usa só POST.
export async function GET() {
  return new NextResponse("Use POST (MCP por HTTP).", { status: 405, headers: { Allow: "POST" } });
}
