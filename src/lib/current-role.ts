import { prisma } from "@/lib/prisma";
import { cached } from "@/lib/mini-cache";
import { impressaoDaSenha } from "@/lib/sessao-senha";
import { CARGO_DESATIVADO } from "@/lib/auditoria-geral";

// Papel (cargo) ATUAL do usuário, lido do banco — reflete uma mudança de cargo SEM
// precisar re-logar. É SÓ LEITURA: nunca modifica o token/sessão (modificar o token
// faz o NextAuth tentar regravar o cookie, o que NÃO é permitido durante o render de
// um Server Component e derruba a página). Seguro: é só mais um SELECT, como os que o
// layout já faz. Se o banco falhar, cai no papel que veio na sessão.
type SessionLike = { user?: { id?: string | null; role?: string | null; pv?: string | null } | null } | null;

export async function currentRole(session: SessionLike): Promise<string | undefined> {
  const fallback = session?.user?.role || undefined;
  const id = session?.user?.id;
  if (!id) return fallback;
  // Cache de 8s por usuário: o layout e cada página chamam isto de novo a cada
  // navegação (quase sempre o mesmo cargo) — sem isto é 1 SELECT a mais em todo
  // clique, multiplicado por todo mundo navegando ao mesmo tempo.
  try {
    const r = await cached(`role:${id}`, 8000, async () => {
      const u = await prisma.user.findUnique({ where: { id }, select: { role: true, passwordHash: true } });
      return { role: u?.role ?? fallback, pv: u ? impressaoDaSenha(u.passwordHash) : null };
    });
    // Senha mudou depois deste login: a sessão antiga é encerrada (cai na tela de "acesso encerrado").
    if (session?.user?.pv && r.pv && session.user.pv !== r.pv) return CARGO_DESATIVADO;
    return r.role;
  } catch {
    return fallback;
  }
}
