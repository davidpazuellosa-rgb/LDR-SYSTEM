import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { currentRole } from "@/lib/current-role";
import { isAdmin } from "@/lib/permissions";
import BasesV2 from "@/components/v2/BasesV2";
import { planilhasV2 } from "@/lib/v2-bases";
import { areasComPct } from "@/lib/v2-areas";
import { listarEspera } from "@/lib/espera";

export const dynamic = "force-dynamic";

// Bases de Dados na V2 (tela da maquete). Pré-vendedor não acessa Bases, como na V1.
export default async function BasesV2Pagina() {
  const session = await auth();
  const papel = (await currentRole(session)) || "ldr";
  if (papel === "prevendedor") redirect("/v2");
  const [{ planilhas, janela }, { areas }, espera] = await Promise.all([planilhasV2(), areasComPct(), listarEspera()]);
  return (
    <BasesV2
      planilhas={planilhas}
      areas={areas.map((a) => ({ id: a.id, nome: a.nome, icone: a.icone, pct: a.pct, metaPct: a.metaPct, situacao: a.situacao }))}
      janela={janela}
      espera={espera}
      admin={isAdmin(papel)}
    />
  );
}
