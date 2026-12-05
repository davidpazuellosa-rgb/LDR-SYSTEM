import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdmin } from "@/lib/permissions";
import { currentRole } from "@/lib/current-role";
import SaudeV2 from "@/components/v2/SaudeV2";

export const dynamic = "force-dynamic";

// Gestão › Saúde dos dados (admin), como na maquete.
export default async function SaudePagina() {
  const session = await auth();
  if (!isAdmin((await currentRole(session)) || "ldr")) redirect("/v2");
  return <SaudeV2 />;
}
