import { NextResponse } from "next/server";
import { requireUser } from "@/lib/guard";
import { syncFromCrm } from "@/lib/crm-sync";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";
import { isAdmin } from "@/lib/permissions";
import { podePessoa } from "@/lib/permissoes-pessoa";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // a sync paginada pode levar dezenas de segundos

// Dispara a sincronização com o HubSpot (somente leitura do CRM).
// `?force=1` ignora o throttle (botão "Sincronizar agora"); sem ele, respeita a
// janela de throttle (gatilhos automáticos da página).
export async function POST(req: Request) {
  const { session, deny } = await requireUser();
  if (deny) return deny;

  // "Sincronizar agora" (ignora o intervalo mínimo) só para administrador ou quem pode importar; para os
  // demais o pedido vira uma sincronização normal, que respeita o intervalo (não estoura a cota do HubSpot).
  const uid = (session?.user as { id?: string } | undefined)?.id;
  const role = session?.user?.role ?? undefined;
  const pediuForcar = new URL(req.url).searchParams.get("force") === "1";
  const force = pediuForcar && (isAdmin(role) || (await podePessoa(uid, role, "data.import")));
  const result = await syncFromCrm({ force });
  // Só registra quando houve consulta de verdade ao HubSpot (não a resposta repetida do throttle).
  if (!result.throttled && !result.running) {
    await registrarAuditoria({ ...atorDaSessao(session), acao: "integracao.hubspot", alvoTipo: "integracao", alvoNome: "Cidade na Mão", detalhes: { origem: "manual", forcado: force, ok: result.ok, detalhe: result.detail ?? null } }, req);
  }
  return NextResponse.json(result);
}
