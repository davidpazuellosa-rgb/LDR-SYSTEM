import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdmin } from "@/lib/permissions";
import { currentRole } from "@/lib/current-role";
import AreasV2 from "@/components/v2/AreasV2";
import { areasComPct, basesComArea } from "@/lib/v2-areas";

export const dynamic = "force-dynamic";

// Gestão → Metas (admin): metas da equipe por área. As metas individuais continuam em Usuários na V1
// até o formulário novo ficar pronto.
export default async function MetasV2() {
  const session = await auth();
  if (!isAdmin((await currentRole(session)) || "ldr")) redirect("/v2");
  const [{ areas, janela }, bases] = await Promise.all([areasComPct(), basesComArea()]);
  return <AreasV2 inicial={{ areas, janela, bases }} />;
}
