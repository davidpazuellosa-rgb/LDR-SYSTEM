import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isAdmin, OPERATOR_ROLES } from "@/lib/permissions";
import { currentRole } from "@/lib/current-role";
import { CAMPANHAS_ATIVAS } from "@/lib/campanhas";
import { ufSiglaEstrita } from "@/lib/uf";
import AreasV2 from "@/components/v2/AreasV2";
import MetasV2 from "@/components/v2/MetasV2";
import { areasComPct, basesComArea } from "@/lib/v2-areas";
import { planilhasV2 } from "@/lib/v2-bases";

export const dynamic = "force-dynamic";

// Gestão › Metas (admin), como na maquete: metas individuais (tabela + Nova meta) e atualização por área.
export default async function MetasPagina() {
  const session = await auth();
  if (!isAdmin((await currentRole(session)) || "ldr")) redirect("/v2");
  const [{ areas, janela }, bases, pessoas, { planilhas }, estados] = await Promise.all([
    areasComPct(), basesComArea(),
    prisma.user.findMany({ where: { role: { in: OPERATOR_ROLES } }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } }),
    planilhasV2(),
    prisma.contact.findMany({ where: { deletedAt: null, estado: { not: null } }, select: { baseId: true, estado: true }, distinct: ["baseId", "estado"] }),
  ]);
  const ufsDe = new Map<string, Set<string>>();
  for (const e of estados) { const uf = ufSiglaEstrita(e.estado); if (uf) ufsDe.set(e.baseId, (ufsDe.get(e.baseId) || new Set()).add(uf)); }
  return (
    <MetasV2
      areas={<AreasV2 inicial={{ areas, janela, bases }} />}
      pessoas={pessoas.map((p) => ({ id: p.id, nome: p.name || p.email }))}
      planilhas={planilhas.map((p) => ({ id: p.id, nome: `${p.orgao} · ${p.regiao}`, ufs: [...(ufsDe.get(p.id) || [])].sort() })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))}
      campanhas={CAMPANHAS_ATIVAS}
    />
  );
}
