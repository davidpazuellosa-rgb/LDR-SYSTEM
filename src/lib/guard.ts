import { podePessoa } from "@/lib/permissoes-pessoa";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isAdmin, type Action } from "@/lib/permissions";
import { currentRole } from "@/lib/current-role";
import { CARGO_DESATIVADO } from "@/lib/auditoria-geral";

type AuthSession = {
  user?: {
    id?: string | null;
    role?: string | null;
  } | null;
} | null;

// 401. O cargo vale o que está no BANCO agora (não o do token de login): mudar o cargo ou
// desativar a conta tem efeito imediato (cache de 8 s), sem esperar a pessoa sair e entrar.
export async function requireUser() {
  const session = (await auth()) as AuthSession;
  if (!session?.user) {
    return { session: null, deny: NextResponse.json({ error: "Não autenticado" }, { status: 401 }) };
  }
  const cargo = await currentRole(session);
  if (cargo === CARGO_DESATIVADO) {
    return { session: null, deny: NextResponse.json({ error: "Conta desativada" }, { status: 401 }) };
  }
  if (cargo && session.user) session.user.role = cargo; // as rotas que leem session.user.role passam a ver o cargo atual
  return { session, deny: null as null };
}

function roleOf(session: AuthSession): string | undefined {
  return session?.user?.role ?? undefined;
}

export async function requireAdmin() {
  const { session, deny } = await requireUser();
  if (deny) return { session: null, deny };
  if (!isAdmin(roleOf(session))) {
    return { session: null, deny: NextResponse.json({ error: "Acesso restrito" }, { status: 403 }) };
  }
  return { session, deny: null as null };
}

export async function requirePermission(action: Action) {
  const { session, deny } = await requireUser();
  if (deny) return { session: null, deny };
  const uid = (session?.user as { id?: string } | undefined)?.id;
  if (!(await podePessoa(uid, roleOf(session), action))) {
    return { session: null, deny: NextResponse.json({ error: "Sem permissão" }, { status: 403 }) };
  }
  return { session, deny: null as null };
}
