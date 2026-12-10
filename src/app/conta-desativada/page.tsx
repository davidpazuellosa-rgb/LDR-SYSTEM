import SasiLogo from "@/components/SasiLogo";
import { logout } from "@/app/(app)/logout-action";

export const dynamic = "force-dynamic";

// A conta foi desativada por um administrador: a pessoa perde o acesso na hora, mesmo com a
// sessão aberta. A página fica fora do app (não carrega dados) e só oferece sair.
export default function ContaDesativadaPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-page-50 px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <SasiLogo height={34} className="text-indigo-700" />
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-lg font-semibold text-slate-900">Acesso encerrado</h1>
          <p className="mt-2 text-sm text-slate-500">
            O seu acesso ao SASI LDR Hub foi encerrado: a conta foi desativada ou a senha foi alterada. Se a senha mudou, é só sair e entrar de novo. Se isso for um engano, fale com um administrador.
          </p>
          <form action={logout} className="mt-6">
            <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700">
              Sair
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
