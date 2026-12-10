import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { authConfig } from "@/auth.config";
import { isInvitePending } from "@/lib/invite";
import { registrarAuditoria, marcarAcesso, CARGO_DESATIVADO } from "@/lib/auditoria-geral";
import { segundosBloqueado, registrarFalha, limparEmail, ipDe } from "@/lib/login-limite";
import { impressaoDaSenha } from "@/lib/sessao-senha";

// Login recusado por excesso de tentativas (a tela mostra uma mensagem própria).
class LimiteDeTentativas extends CredentialsSignin { code = "limite"; }
// Hash de mentira: e-mail desconhecido gasta o mesmo tempo que e-mail conhecido (sem dar pista de quem existe).
const HASH_FALSO = "$2b$10$9t2G8aOaPQg.VpX4WiNeouT8UDpqFo9ing.XO9Tx6eYUu85LSh3hm";

async function ensureSeedAdmin(email: string, password: string) {
  const seedEmail = (process.env.SEED_ADMIN_EMAIL || "admin@sasi.com").toLowerCase().trim();
  const seedPassword = process.env.SEED_ADMIN_PASSWORD;
  // Sem SEED_ADMIN_PASSWORD no ambiente não existe administrador-semente (nenhuma senha padrão no código).
  if (!seedPassword || email !== seedEmail || password !== seedPassword) return null;

  const passwordHash = await bcrypt.hash(seedPassword, 10);

  return prisma.user.upsert({
    where: { email: seedEmail },
    update: {
      name: process.env.SEED_ADMIN_NAME || "Administrador SASI",
      role: "admin",
      passwordHash,
    },
    create: {
      email: seedEmail,
      name: process.env.SEED_ADMIN_NAME || "Administrador SASI",
      role: "admin",
      passwordHash,
    },
  });
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  events: {
    // Saída do sistema (botão Sair).
    async signOut(msg) {
      const t = ("token" in msg ? msg.token : null) as { id?: string; role?: string; email?: string; name?: string } | null;
      if (t?.id) await registrarAuditoria({ acao: "logout", atorId: t.id, atorNome: t.name || t.email || null, atorCargo: t.role ?? null, alvoTipo: "usuario", alvoId: t.id });
    },
  },
  providers: [
    Credentials({
      credentials: {
        email: { label: "E-mail", type: "email" },
        password: { label: "Senha", type: "password" },
      },
      async authorize(credentials, request) {
        const email = String(credentials?.email || "").toLowerCase().trim();
        const password = String(credentials?.password || "");
        if (!email || !password) return null;

        // Anti força bruta: passou do limite, nem confere a senha.
        const ip = ipDe(request);
        if (segundosBloqueado(email, ip) > 0) throw new LimiteDeTentativas();

        // Falha de login: registra o e-mail tentado (nunca a senha) para a auditoria.
        const falhou = async (motivo: string, userId?: string | null) => {
          if (registrarFalha(email, ip)) motivo = `${motivo} (e-mail travado por 15 min: 5 falhas seguidas)`;
          await registrarAuditoria({ acao: "login.falha", atorId: userId ?? null, atorNome: email, alvoTipo: "usuario", alvoId: userId ?? null, alvoNome: email, detalhes: { motivo } }, request);
          return null;
        };

        const existingUser = await prisma.user.findUnique({ where: { email } });
        let user = existingUser || (await ensureSeedAdmin(email, password));
        if (!user) { await bcrypt.compare(password, HASH_FALSO); return falhou("e-mail desconhecido"); }

        // Conta DESATIVADA (pessoa removida): não entra, mesmo com a senha certa.
        if (user.role === CARGO_DESATIVADO) return falhou("conta desativada", user.id);

        // Conta convidada que ainda não definiu a senha não pode logar.
        if (isInvitePending(user.passwordHash)) return falhou("convite pendente", user.id);

        let ok = await bcrypt.compare(password, user.passwordHash);
        if (!ok) {
          const seedAdmin = await ensureSeedAdmin(email, password);
          if (!seedAdmin) return falhou("senha incorreta", user.id);
          user = seedAdmin;
          ok = true;
        }

        if (!ok) return falhou("senha incorreta", user.id);

        limparEmail(email);
        await Promise.all([
          registrarAuditoria({ acao: "login.ok", atorId: user.id, atorNome: user.name || user.email, atorCargo: user.role, alvoTipo: "usuario", alvoId: user.id, alvoNome: user.email }, request),
          marcarAcesso(user.id, user.name, user.email),
        ]);

        return {
          id: user.id,
          email: user.email,
          name: user.name || undefined,
          role: user.role,
          pv: impressaoDaSenha(user.passwordHash), // a sessão deixa de valer se a senha mudar
        };
      },
    }),
  ],
});
