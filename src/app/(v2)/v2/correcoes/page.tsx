import { auth } from "@/auth";
import CorrecoesV2 from "@/components/v2/CorrecoesV2";
import { carregarFilaCorrecoes } from "@/lib/correcoes-fila";

export const dynamic = "force-dynamic";

// Correções na V2: a mesma fila da V1 (mesmas regras de campanha ativa e de proprietário),
// em lista + ficha.
export default async function CorrecoesV2Pagina({ searchParams }: { searchParams: Promise<{ sem?: string }> }) {
  const modoSem = (await searchParams).sem === "1";
  const session = await auth();
  const { pending, semCampanha, prevendedor, semVinculo } = await carregarFilaCorrecoes(session, { semCampanha: modoSem });
  if (semVinculo) {
    return (
      <div className="mx-auto mt-10 max-w-xl rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-6 text-center text-[var(--v2-mudo)]">
        Seu usuário ainda não está vinculado a um &quot;Proprietário&quot; do HubSpot. Peça a um administrador para fazer o vínculo em Usuários — aí a sua fila aparece aqui.
      </div>
    );
  }
  return <CorrecoesV2 key={modoSem ? "sem" : "ativas"} inicial={pending} semCampanha={semCampanha} modoSem={modoSem} prevendedor={prevendedor} />;
}
