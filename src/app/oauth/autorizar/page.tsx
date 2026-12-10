import { auth } from "@/auth";
import { currentRole } from "@/lib/current-role";
import { isAdmin } from "@/lib/permissions";
import { cliente } from "@/lib/mcp-oauth";
import AutorizarIa from "@/app/oauth/autorizar/AutorizarIa";

export const dynamic = "force-dynamic";

// Sites de IA que conhecemos. Qualquer outro volta com um aviso forte na tela.
const DOMINIOS_CONHECIDOS = ["claude.ai", "claude.com", "anthropic.com", "chatgpt.com", "openai.com", "localhost"];

// Tela que a IA abre para pedir acesso ao LDR Hub (OAuth). Exige login (o middleware leva ao login e
// o login devolve para cá). Confere o conector e o endereço de retorno antes de mostrar a escolha.
export default async function AutorizarPagina({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await auth();
  const cli = sp.client_id ? await cliente(sp.client_id) : null;
  const erro = !cli ? "Conector desconhecido. Tente conectar de novo pela sua IA."
    : !sp.redirect_uri || !cli.redirectUris.includes(sp.redirect_uri) ? "O endereço de retorno não confere com o cadastrado pela IA."
    : sp.response_type !== "code" || !sp.code_challenge || (sp.code_challenge_method && sp.code_challenge_method !== "S256") ? "Pedido de acesso incompleto (falta o código de segurança)."
    : null;
  return (
    <main className="grid min-h-dvh place-items-center bg-[#f7f8fa] p-4 text-[13.5px] text-[#334155]">
      <div className="w-[min(460px,100%)] rounded-[18px] border border-[#e9edf3] bg-white p-6 shadow-[0_12px_40px_rgba(13,33,73,.08)]">
        {erro || !cli ? (
          <><h1 className="mb-2 text-[18px] font-semibold text-[#0d2149]">Não foi possível conectar</h1><p className="text-[#64748b]">{erro}</p></>
        ) : (
          <AutorizarIa retorno={new URL(sp.redirect_uri!).hostname} conhecido={DOMINIOS_CONHECIDOS.some((d) => new URL(sp.redirect_uri!).hostname === d || new URL(sp.redirect_uri!).hostname.endsWith("." + d))} ia={cli.nome} admin={isAdmin(await currentRole(session))} pessoa={session?.user?.name || session?.user?.email || ""} pedido={{ client_id: cli.id, redirect_uri: sp.redirect_uri!, code_challenge: sp.code_challenge!, state: sp.state || "", scope: sp.scope || "" }} />
        )}
      </div>
    </main>
  );
}
