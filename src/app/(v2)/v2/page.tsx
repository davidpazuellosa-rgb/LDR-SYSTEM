import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/permissions";
import { currentRole } from "@/lib/current-role";
import MeuDia from "@/components/v2/MeuDia";
import { metasAtivas, proximasLinhas, ultimos7Dias, saudacao } from "@/lib/v2-meu-dia";

export const dynamic = "force-dynamic";

// Início da V2: o LDR cai no Meu dia; o administrador, no Painel da equipe.
export default async function InicioV2() {
  const session = await auth();
  const admin = isAdmin((await currentRole(session)) || "ldr");
  if (admin) redirect("/v2/painel");
  const id = (session?.user as { id?: string } | undefined)?.id || "";
  const [metas, prox, dias, correcoesPendentes] = await Promise.all([
    metasAtivas(id),
    proximasLinhas(id),
    ultimos7Dias(id),
    prisma.correction.count({ where: { status: "pending" } }),
  ]);
  return (
    <MeuDia
      nome={session?.user?.name || session?.user?.email || ""}
      saudacao={saudacao()}
      metas={metas}
      proximas={prox.lista}
      incompletas={prox.incompletas}
      dias={dias}
      correcoesPendentes={correcoesPendentes}
    />
  );
}
