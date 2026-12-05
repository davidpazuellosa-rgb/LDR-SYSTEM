import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/permissions";
import { currentRole } from "@/lib/current-role";
import { ufSiglaEstrita } from "@/lib/uf";
import { planilhasV2 } from "@/lib/v2-bases";
import TerritoriosV2 from "@/components/v2/TerritoriosV2";

export const dynamic = "force-dynamic";

// Gestão › Territórios (admin), como na maquete.
export default async function TerritoriosPagina() {
  const session = await auth();
  if (!isAdmin((await currentRole(session)) || "ldr")) redirect("/v2");
  const [{ planilhas }, estados] = await Promise.all([
    planilhasV2(),
    prisma.contact.findMany({ where: { deletedAt: null, estado: { not: null } }, select: { baseId: true, estado: true }, distinct: ["baseId", "estado"] }),
  ]);
  const ufsDe = new Map<string, Set<string>>();
  for (const e of estados) { const uf = ufSiglaEstrita(e.estado); if (uf) ufsDe.set(e.baseId, (ufsDe.get(e.baseId) || new Set()).add(uf)); }
  return <TerritoriosV2 planilhas={planilhas.map((p) => ({ id: p.id, nome: `${p.orgao} · ${p.regiao}`, ufs: [...(ufsDe.get(p.id) || [])].sort() })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))} />;
}
