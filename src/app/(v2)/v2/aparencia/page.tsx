import { auth } from "@/auth";
import AparenciaV2 from "@/components/v2/AparenciaV2";
import { lerPreferencias } from "@/lib/v2-preferencias";

export const dynamic = "force-dynamic";

export default async function AparenciaPagina() {
  const session = await auth();
  const id = (session?.user as { id?: string } | undefined)?.id || "";
  return <AparenciaV2 inicial={await lerPreferencias(id)} userId={id} nome={session?.user?.name || session?.user?.email || ""} />;
}
