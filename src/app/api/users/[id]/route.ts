import { PERMISSOES_PESSOA, definirPermissao, permissoesDe } from "@/lib/permissoes-pessoa";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/guard";
import { ROLE_LABELS, ROLES } from "@/lib/permissions";
import { makeInvite, buildInviteLink } from "@/lib/invite";
import { sendInviteEmail } from "@/lib/email";
import { setProprietarioDoUsuario } from "@/lib/user-proprietario";
import { invalidarCache } from "@/lib/mini-cache";
import { registrarAuditoria, atorDaSessao, desativarUsuario, reativarUsuario, CARGO_DESATIVADO } from "@/lib/auditoria-geral";
import { definirV2 } from "@/lib/v2";
import { avisar } from "@/lib/v2-avisos";

// Edita um usuário (admin): nome, cargo, ou gera um novo link de convite/redefinição.
// O admin NUNCA define a senha — só envia o link para a pessoa definir a própria.
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const selfId = (session.user as { id?: string }).id;
  const ator = atorDaSessao(session);

  // Ação: reativar uma conta desativada (volta com o cargo que tinha).
  if (body?.action === "reativar") {
    const alvo = await prisma.user.findUnique({ where: { id }, select: { email: true, role: true } });
    if (!alvo) return NextResponse.json({ error: "Usuário não encontrado." }, { status: 404 });
    if (alvo.role !== CARGO_DESATIVADO) return NextResponse.json({ error: "Essa conta não está desativada." }, { status: 400 });
    const r = await reativarUsuario(id);
    invalidarCache(`role:${id}`);
    await registrarAuditoria({ ...ator, acao: "usuario.reativado", alvoTipo: "usuario", alvoId: id, alvoNome: alvo.email, detalhes: { cargo: r?.cargo } }, req);
    return NextResponse.json({ ok: true, role: r?.cargo });
  }

  // Conta desativada só pode ser reativada (não se edita cargo/nome de quem foi removido).
  const atual = await prisma.user.findUnique({ where: { id }, select: { role: true, email: true, name: true } });
  if (!atual) return NextResponse.json({ error: "Usuário não encontrado." }, { status: 404 });
  if (atual.role === CARGO_DESATIVADO) return NextResponse.json({ error: "Conta desativada: reative antes de editar." }, { status: 400 });

  // Ação: ligar ou desligar a V2 para esta pessoa (liberação por pessoa; a V1 continua igual).
  if (body?.action === "permissao") {
    const acao = PERMISSOES_PESSOA.find(([k]) => k === body?.acao)?.[0];
    if (!acao) return NextResponse.json({ error: "Permissão inválida." }, { status: 400 });
    if (atual.role === "admin") return NextResponse.json({ error: "Administrador já pode tudo." }, { status: 400 });
    const ligado = typeof body?.ligado === "boolean" ? body.ligado : null;
    await definirPermissao(id, acao, ligado, ator.atorId);
    await registrarAuditoria({ ...ator, acao: "usuario.permissao", alvoTipo: "usuario", alvoId: id, alvoNome: atual.email, detalhes: { permissao: acao, ligado } }, req);
    return NextResponse.json({ ok: true, permissoes: await permissoesDe(id, atual.role) });
  }
  if (body?.action === "v2") {
    if (typeof body?.ligado !== "boolean") return NextResponse.json({ error: "Informe ligado: true ou false." }, { status: 400 });
    await definirV2(id, body.ligado);
    if (body.ligado) await avisar(id, { tipo: "sistema", titulo: "A V2 do LDR Hub foi liberada para você", detalhe: "Você entra pela V2 a partir de agora. A V1 continua no menu da sua conta.", link: "/v2" });
    await registrarAuditoria({ ...ator, acao: body.ligado ? "usuario.v2_ligada" : "usuario.v2_desligada", alvoTipo: "usuario", alvoId: id, alvoNome: atual.email }, req);
    return NextResponse.json({ ok: true, v2: body.ligado });
  }

  // Ação: (re)gerar link para a pessoa definir a senha. Coloca a conta em "pendente"
  // até ela definir uma nova senha pelo link.
  if (body?.action === "reinvite") {
    const target = await prisma.user.findUnique({ where: { id }, select: { id: true, email: true, name: true, role: true } });
    if (!target) return NextResponse.json({ error: "Usuário não encontrado." }, { status: 404 });
    const { token, sentinel } = makeInvite(id);
    await prisma.user.update({ where: { id }, data: { passwordHash: sentinel } });
    const inviteLink = buildInviteLink(req, token);
    const mail = await sendInviteEmail({ to: target.email, name: target.name, link: inviteLink, role: ROLE_LABELS[target.role] || target.role });
    // O link só volta para o administrador quando não há provedor de e-mail configurado (fica na auditoria).
    const semEmail = !mail.sent && !process.env.RESEND_API_KEY;
    await registrarAuditoria({ ...ator, acao: "usuario.convite_reenviado", alvoTipo: "usuario", alvoId: id, alvoNome: target.email, detalhes: { emailEnviado: mail.sent, linkMostradoAoAdmin: semEmail } }, req);
    return NextResponse.json({ ok: true, emailSent: mail.sent, emailReason: mail.reason, ...(semEmail ? { inviteLink } : {}) });
  }

  const data: Record<string, string> = {};
  if (typeof body?.name === "string") data.name = body.name.trim();
  if (body?.role && ROLES.includes(body.role)) {
    if (id === selfId && body.role !== "admin") {
      return NextResponse.json({ error: "Você não pode alterar o seu próprio cargo." }, { status: 400 });
    }
    data.role = body.role;
  }

  const user = await prisma.user.update({
    where: { id },
    data,
    select: { id: true, name: true, email: true, role: true, createdAt: true },
  });
  // Cargo mudou: não espera os 8s do cache expirarem sozinhos (ver src/lib/current-role.ts).
  if ("role" in data) invalidarCache(`role:${id}`);
  if ("role" in data && data.role !== atual.role) {
    await registrarAuditoria({ ...ator, acao: "usuario.cargo", alvoTipo: "usuario", alvoId: id, alvoNome: atual.email, detalhes: { de: atual.role, para: data.role } }, req);
  }
  if ("name" in data && data.name !== (atual.name || "")) {
    await registrarAuditoria({ ...ator, acao: "usuario.nome", alvoTipo: "usuario", alvoId: id, alvoNome: atual.email, detalhes: { de: atual.name, para: data.name } }, req);
  }

  // Vínculo com o "Proprietário" do HubSpot (Pré-vendedor). Se sair do cargo
  // prevendedor, o vínculo é removido.
  if (typeof body?.proprietario === "string") {
    await setProprietarioDoUsuario(id, body.proprietario);
    await registrarAuditoria({ ...ator, acao: "usuario.proprietario", alvoTipo: "usuario", alvoId: id, alvoNome: atual.email, detalhes: { proprietario: body.proprietario } }, req);
  } else if (body?.role && body.role !== "prevendedor") {
    await setProprietarioDoUsuario(id, null);
  }

  return NextResponse.json(user);
}

// "Remove" um usuário (admin): DESATIVA a conta. Ela perde o acesso na hora, mas continua
// guardada (data, motivo e quem desativou) e tudo o que a pessoa fez segue ligado ao nome dela.
// Não permite desativar a si mesmo nem o último admin ativo.
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;

  const { id } = await params;
  const selfId = (session.user as { id?: string }).id;
  if (id === selfId) {
    return NextResponse.json({ error: "Você não pode desativar a si mesmo." }, { status: 400 });
  }
  const body = await req.json().catch(() => ({}));
  const motivo = typeof body?.motivo === "string" && body.motivo.trim() ? body.motivo.trim().slice(0, 300) : null;

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) return NextResponse.json({ error: "Usuário não encontrado." }, { status: 404 });
  if (target.role === CARGO_DESATIVADO) return NextResponse.json({ error: "Essa conta já está desativada." }, { status: 400 });

  if (target.role === "admin") {
    const admins = await prisma.user.count({ where: { role: "admin" } });
    if (admins <= 1) {
      return NextResponse.json({ error: "Não é possível desativar o último administrador." }, { status: 400 });
    }
  }

  const ator = atorDaSessao(session);
  await desativarUsuario(id, { id: ator.atorId, nome: ator.atorNome }, motivo);
  invalidarCache(`role:${id}`);
  await registrarAuditoria({ ...ator, acao: "usuario.desativado", alvoTipo: "usuario", alvoId: id, alvoNome: target.email, detalhes: { cargo: target.role, motivo } }, req);
  return NextResponse.json({ ok: true });
}
