import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { currentRole } from "@/lib/current-role";
import { isAdmin, OPERATOR_ROLES } from "@/lib/permissions";
import { planilhasV2 } from "@/lib/v2-bases";
import PrazosV2 from "@/components/v2/PrazosV2";

export const dynamic = "force-dynamic";

export default async function PrazosPagina() {
  const session = await auth();
  const papel = (await currentRole(session)) || "ldr";
  const admin = isAdmin(papel);
  const me = { id: (session?.user as { id?: string } | undefined)?.id || "", nome: session?.user?.name || session?.user?.email || "Você" };
  const [pessoas, planilhas] = admin
    ? await Promise.all([
        prisma.user.findMany({ where: { role: { in: OPERATOR_ROLES } }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } }),
        planilhasV2().then((r) => r.planilhas.map((p) => ({ id: p.id, nome: `${p.orgao} · ${p.regiao}` })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))),
      ])
    : [[], []];
  return <PrazosV2 me={me} admin={admin} pessoas={pessoas.map((p) => ({ id: p.id, nome: p.name || p.email }))} planilhas={planilhas} />;
}
