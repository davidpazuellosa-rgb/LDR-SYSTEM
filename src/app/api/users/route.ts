import { permissoesDe } from "@/lib/permissoes-pessoa";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/guard";
import { ROLE_LABELS, ROLES } from "@/lib/permissions";
import { makeInvite, isInvitePending, buildInviteLink } from "@/lib/invite";
import { sendInviteEmail } from "@/lib/email";
import { setProprietarioDoUsuario } from "@/lib/user-proprietario";
import { registrarAuditoria, registrarConcessao, atorDaSessao, fichasDeUsuarios, CARGO_DESATIVADO } from "@/lib/auditoria-geral";
import { usuariosNaV2 } from "@/lib/v2";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Lista usuários (admin). Inclui o status "pending" (convite ainda não aceito),
// SEM nunca expor o passwordHash.
export async function GET() {
  const { deny } = await requireAdmin();
  if (deny) return deny;

  const [users, fichas, naV2] = await Promise.all([
    prisma.user.findMany({
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, email: true, role: true, createdAt: true, passwordHash: true },
    }),
    fichasDeUsuarios(),
    usuariosNaV2(),
  ]);
  const permissoes = new Map(await Promise.all(users.map(async (u) => [u.id, await permissoesDe(u.id, u.role === CARGO_DESATIVADO ? "desativado" : u.role)] as const)));
  return NextResponse.json(
    users.map((u) => {
      const f = fichas.get(u.id);
      const desativado = u.role === CARGO_DESATIVADO;
      return {
        id: u.id, name: u.name, email: u.email, createdAt: u.createdAt, pending: isInvitePending(u.passwordHash),
        // Conta desativada aparece com o cargo que tinha, marcada como desativada.
        role: desativado ? f?.cargoAnterior || "ldr" : u.role,
        desativado,
        desativadoEm: desativado ? f?.desativadoEm ?? null : null,
        desativadoPor: desativado ? f?.desativadoPorNome ?? null : null,
        motivo: desativado ? f?.motivo ?? null : null,
        ultimoAcesso: f?.ultimoAcesso ?? null,
        concedidoPor: f?.concedidoPorNome ?? null,
        v2: naV2.has(u.id),
        permissoes: permissoes.get(u.id) ?? [],
      };
    })
  );
}

// Convida um novo usuário (admin): define nome, e-mail e CARGO. NÃO define senha —
// a pessoa define a própria senha pelo link do convite. O link vai SÓ por e-mail para a pessoa convidada (não é devolvido ao administrador).
export async function POST(req: Request) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;
  const ator = atorDaSessao(session);

  const body = await req.json().catch(() => ({}));
  const email = String(body?.email || "").toLowerCase().trim();
  const name = body?.name ? String(body.name).trim() : null;
  const role = ROLES.includes(body?.role) ? body.role : "ldr";

  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ error: "Informe um e-mail válido." }, { status: 400 });
  }
  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) return NextResponse.json({ error: "Já existe um usuário com esse e-mail." }, { status: 400 });

  // Cria em estado "pendente" e gera o convite (token guardado como sentinela).
  const created = await prisma.user.create({
    data: { email, name, role, passwordHash: "invite$pending" },
    select: { id: true, name: true, email: true, role: true, createdAt: true },
  });
  const { token, sentinel } = makeInvite(created.id);
  await prisma.user.update({ where: { id: created.id }, data: { passwordHash: sentinel } });

  // Pré-vendedor: vincula ao "Proprietário" do HubSpot (escopo da correção).
  if (role === "prevendedor") await setProprietarioDoUsuario(created.id, body?.proprietario ?? null);

  await registrarConcessao(created.id, ator.atorId, ator.atorNome, created.name, created.email);
  await registrarAuditoria({ ...ator, acao: "usuario.criado", alvoTipo: "usuario", alvoId: created.id, alvoNome: created.email, detalhes: { cargo: role } }, req);

  const inviteLink = buildInviteLink(req, token);
  const mail = await sendInviteEmail({ to: created.email, name: created.name, link: inviteLink, role: ROLE_LABELS[role] || role });
  // O link NUNCA volta para quem convidou: só a pessoa convidada (por e-mail) pode definir a própria senha.
  await registrarAuditoria({ ...ator, acao: "convite.link_gerado", alvoTipo: "usuario", alvoId: created.id, alvoNome: created.email, detalhes: { emailEnviado: mail.sent } }, req);
  // Sem provedor de e-mail configurado, o link volta para o admin mandar por outro meio (fica na auditoria).
  const semEmail = !mail.sent && !process.env.RESEND_API_KEY;
  if (semEmail) await registrarAuditoria({ ...ator, acao: "convite.link_gerado", alvoTipo: "usuario", alvoId: created.id, alvoNome: created.email, detalhes: { linkMostradoAoAdmin: true, motivo: "sem e-mail configurado" } }, req);
  return NextResponse.json({ ...created, pending: true, emailSent: mail.sent, emailReason: mail.reason, ...(semEmail ? { inviteLink } : {}) });
}
