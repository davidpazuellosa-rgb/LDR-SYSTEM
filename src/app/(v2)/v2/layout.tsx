import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { auth } from "@/auth";
import { isAdmin } from "@/lib/permissions";
import { currentRole } from "@/lib/current-role";
import { CARGO_DESATIVADO } from "@/lib/auditoria-geral";
import { usaV2 } from "@/lib/v2";
import V2Shell from "@/components/v2/V2Shell";
import { buildMinhasMetas } from "@/lib/minhas-metas";
import { cached } from "@/lib/mini-cache";
import type { FaixaMeta } from "@/components/v2/FaixaMetas";

// Metas ativas da pessoa para a faixa do topo. Cache curto: o layout roda a cada página.
// Só leitura: não marca "meta vista" (isso continua sendo abrir Minhas metas). Falha = sem faixa.
async function metasDaFaixa(userId: string): Promise<FaixaMeta[]> {
  try {
    return await cached(`v2:faixa:${userId}`, 30000, async () => {
      const { ativas } = await buildMinhasMetas(userId, { marcarVistoAoAbrir: false });
      return ativas.map((a) => ({ id: a.id, prazo: a.prazo, tipo: a.tipo, rotulo: a.rotulo, feito: a.feito, alvo: a.alvo, esperado: a.esperado, status: a.status }));
    });
  } catch (e) {
    console.error("[v2] faixa de metas falhou:", (e as Error).message);
    return [];
  }
}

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

  const admin = isAdmin(role);
  const metas = !admin && id ? await metasDaFaixa(id) : [];
  // Menu e faixa recolhidos vêm do cookie: a página já nasce do jeito que a pessoa deixou (sem piscar).
  const jar = await cookies();
  const menuRecolhido = jar.get("v2_menu")?.value === "1";
  const faixaRecolhida = jar.get("v2_faixa")?.value === "1";

  return (
    <V2Shell user={{ name: session.user.name, email: session.user.email }} admin={admin} metas={metas} menuRecolhido={menuRecolhido} faixaRecolhida={faixaRecolhida}>
      {children}
    </V2Shell>
  );
}
