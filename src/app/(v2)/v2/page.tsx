import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdmin } from "@/lib/permissions";
import { currentRole } from "@/lib/current-role";
import EmConstrucao from "@/components/v2/EmConstrucao";
import { itemDoCaminho } from "@/components/v2/nav";

export const dynamic = "force-dynamic";

// Início da V2: o LDR cai no Meu dia; o administrador, no Painel da equipe.
export default async function InicioV2() {
  const session = await auth();
  const admin = isAdmin((await currentRole(session)) || "ldr");
  if (admin) redirect("/v2/painel");
  return <EmConstrucao item={itemDoCaminho("/v2", false)?.item ?? null} />;
}
