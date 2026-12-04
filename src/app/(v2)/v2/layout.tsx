import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdmin } from "@/lib/permissions";
import { currentRole } from "@/lib/current-role";
import { CARGO_DESATIVADO } from "@/lib/auditoria-geral";
import { usaV2 } from "@/lib/v2";
import V2Shell from "@/components/v2/V2Shell";

export const dynamic = "force-dynamic";

// Toda página da V2 passa por aqui: exige login, conta ativa e a V2 ligada para a pessoa.
// Quem não foi liberado volta para a V1 (o dashboard), sem mensagem de erro.
export default async function V2Layout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const role = (await currentRole(session)) || "ldr";
  if (role === CARGO_DESATIVADO) redirect("/conta-desativada");
  const id = (session.user as { id?: string }).id;
  if (!(await usaV2(id))) redirect("/dashboard");

  return (
    <V2Shell user={{ name: session.user.name, email: session.user.email }} admin={isAdmin(role)}>
      {children}
    </V2Shell>
  );
}
