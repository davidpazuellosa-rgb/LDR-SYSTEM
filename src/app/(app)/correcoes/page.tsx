import { auth } from "@/auth";
import PageHeader from "@/components/PageHeader";
import CorrectionsList from "@/components/CorrectionsList";
import CrmSync from "@/components/CrmSync";
import { carregarFilaCorrecoes } from "@/lib/correcoes-fila";
import { SEM_CAMPANHA } from "@/components/CorrectionsList";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function CorrecoesPage({ searchParams }: { searchParams: Promise<{ sem?: string }> }) {
  const modoSem = (await searchParams).sem === "1";
  const session = await auth();
  const { pending, semCampanha, prevendedor, semVinculo } = await carregarFilaCorrecoes(session, { semCampanha: modoSem, rotuloSem: SEM_CAMPANHA });

  return (
    <>
      <PageHeader title="Correção de Contatos" action={prevendedor ? undefined : <CrmSync />} />
      <div className="space-y-8 p-8">
        <section>
          {semVinculo ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-12 text-center shadow-sm">
              <p className="text-sm text-amber-700">
                Seu usuário ainda não está vinculado a um &quot;Proprietário&quot; do HubSpot.
                Peça a um administrador para fazer o vínculo em Usuários — aí a sua fila de
                correção aparece aqui.
              </p>
            </div>
          ) : pending.length === 0 && semCampanha === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
              <p className="text-sm text-slate-500">
                Nenhuma correção pendente. A integração com o HubSpot é sincronizada
                automaticamente — assim que aparecer um telefone incorreto no CRM, ele
                surge aqui.
              </p>
            </div>
          ) : (
            <>
              {modoSem && (
                <Link href="/correcoes" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-700">
                  ← Voltar às campanhas ativas
                </Link>
              )}
              <CorrectionsList items={pending} hideProprietario={prevendedor} semCampanha={semCampanha} />
            </>
          )}
        </section>
      </div>
    </>
  );
}
