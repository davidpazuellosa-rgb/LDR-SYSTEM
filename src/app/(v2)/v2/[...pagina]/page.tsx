import { auth } from "@/auth";
import { isAdmin } from "@/lib/permissions";
import { currentRole } from "@/lib/current-role";
import EmConstrucao from "@/components/v2/EmConstrucao";
import { itemDoCaminho } from "@/components/v2/nav";

export const dynamic = "force-dynamic";

// Qualquer tela da V2 que ainda não tem página própria cai aqui e leva para a V1.
export default async function TelaV2({ params }: { params: Promise<{ pagina: string[] }> }) {
  const { pagina } = await params;
  const session = await auth();
  const admin = isAdmin((await currentRole(session)) || "ldr");
  return <EmConstrucao item={itemDoCaminho(`/v2/${pagina.join("/")}`, admin)?.item ?? null} />;
}
