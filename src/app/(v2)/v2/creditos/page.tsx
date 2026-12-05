import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isAdmin, OPERATOR_ROLES } from "@/lib/permissions";
import { currentRole } from "@/lib/current-role";
import CreditosV2 from "@/components/v2/CreditosV2";

export const dynamic = "force-dynamic";

// Gestão › Revisão de créditos (admin), como na maquete.
export default async function CreditosPagina() {
  const session = await auth();
  if (!isAdmin((await currentRole(session)) || "ldr")) redirect("/v2");
  const pessoas = await prisma.user.findMany({ where: { role: { in: OPERATOR_ROLES } }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } });
  return <CreditosV2 pessoas={pessoas.map((p) => ({ id: p.id, nome: p.name || p.email }))} />;
}
