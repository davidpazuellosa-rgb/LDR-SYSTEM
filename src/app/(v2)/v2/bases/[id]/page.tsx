import { auth } from "@/auth";
import PlanilhaV1 from "@/app/(app)/bases/[id]/page";
import NotasLinha from "@/components/v2/NotasLinha";

export const dynamic = "force-dynamic";

// Planilha na V2: a planilha de hoje (mesmos dados e ferramentas) + o painel de notas da linha ativa.
export default async function PlanilhaV2(props: { params: Promise<{ id: string }>; searchParams: Promise<{ regiao?: string }> }) {
  const session = await auth();
  const meId = (session?.user as { id?: string } | undefined)?.id || "";
  return (
    <>
      {await PlanilhaV1(props)}
      <NotasLinha meId={meId} />
    </>
  );
}
