import { NextResponse } from "next/server";
import { requireUser } from "@/lib/guard";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";
import { chaveAtivaDe, chavesAtivas, gerarChave, revogar, ESCOPOS, escoposDoCargo, IAS, VALIDADES, type Escopo } from "@/lib/mcp";
import { avisar } from "@/lib/v2-avisos";

export const dynamic = "force-dynamic";

// A minha chave (todos) e, para o admin, as chaves ativas da equipe.
export async function GET() {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  const me = atorDaSessao(session);
  return NextResponse.json({ minha: await chaveAtivaDe(me.atorId || ""), equipe: me.atorCargo === "admin" ? await chavesAtivas() : null });
}

// { ia, escopos: [...], validade: "30"|"90"|"365" } → gera a chave (aparece só nesta resposta).
export async function POST(req: Request) {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  const me = atorDaSessao(session);
  const b = await req.json().catch(() => ({}));
  const ia = (IAS as readonly string[]).includes(b?.ia) ? String(b.ia) : null;
  const escopos = (Array.isArray(b?.escopos) ? b.escopos : []).filter((e: unknown): e is Escopo => ESCOPOS.some(([k]) => k === e));
  const dias = VALIDADES[String(b?.validade) as keyof typeof VALIDADES];
  if (!ia || !escopos.length || !dias) return NextResponse.json({ error: "Escolha a IA, pelo menos uma permissão e a validade." }, { status: 400 });
  const permitidos = escoposDoCargo([...new Set(escopos)] as Escopo[], me.atorCargo || "");
  if (!permitidos.length) return NextResponse.json({ error: "Escolha pelo menos uma permissão que o seu cargo permite." }, { status: 400 });
  const { chave, registro } = await gerarChave(me.atorId || "", ia, permitidos, dias);
  await registrarAuditoria({ ...me, acao: "mcp.chave_criada", alvoTipo: "mcp", alvoId: registro.id, alvoNome: ia, detalhes: { escopos: registro.escopos, dias } }, req);
  return NextResponse.json({ chave, registro });
}

// ?id=… revoga: a própria chave, ou qualquer uma se for admin.
export async function DELETE(req: Request) {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  const me = atorDaSessao(session);
  const id = new URL(req.url).searchParams.get("id") || "";
  const minha = await chaveAtivaDe(me.atorId || "");
  if (me.atorCargo !== "admin" && minha?.id !== id) return NextResponse.json({ error: "Esta chave não é sua." }, { status: 403 });
  const r = await revogar(id, me.atorId || "");
  if (!r) return NextResponse.json({ error: "Chave não encontrada ou já revogada." }, { status: 404 });
  await registrarAuditoria({ ...me, acao: "mcp.chave_revogada", alvoTipo: "mcp", alvoId: id, detalhes: { dono: r.userId } }, req);
  if (r.userId !== me.atorId) await avisar(r.userId, { tipo: "sistema", titulo: "Sua conexão de IA foi desconectada", detalhe: "O administrador revogou a chave. Gere outra em Configurações › Integrações, se precisar.", link: "/v2/configuracoes?aba=integra" });
  return NextResponse.json({ ok: true });
}
