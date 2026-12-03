import { NextResponse } from "next/server";
import { compactarAuditoria, verificacaoCompleta } from "@/lib/auditoria-arquivo";
import { registrarAuditoria } from "@/lib/auditoria-geral";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Rotina diária da auditoria: (1) compacta meses inteiros com mais de 90 dias em arquivo comprimido,
// (2) apaga arquivos com mais de 5 anos, (3) confere a cadeia e os arquivos e deixa o resultado na trilha.
// Protegida pelo CRON_SECRET, igual aos outros crons.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const compactacao = await compactarAuditoria();
  if (compactacao.arquivosCriados.length || compactacao.arquivosApagadosPorRetencao.length || compactacao.erros.length) {
    await registrarAuditoria({
      acao: "sistema.auditoria_compactada",
      atorNome: "Rotina automática",
      detalhes: { criados: compactacao.arquivosCriados, linhas: compactacao.linhasMovidas, apagadosRetencao: compactacao.arquivosApagadosPorRetencao, erros: compactacao.erros },
    });
  }
  const v = await verificacaoCompleta();
  await registrarAuditoria({
    acao: "sistema.auditoria_verificada",
    atorNome: "Rotina automática",
    detalhes: { ok: v.ok, registros: v.cadeia.total, arquivosMensais: v.cadeia.arquivosMensais ?? 0, arquivosConferidos: v.arquivos.verificados, quebrouEmSeq: v.cadeia.quebrouEmSeq, motivo: v.cadeia.motivo, problemas: v.arquivos.problemas },
  });
  if (!v.ok) console.error("[auditoria] VERIFICAÇÃO FALHOU", JSON.stringify({ cadeia: v.cadeia, arquivos: v.arquivos }));
  return NextResponse.json({ compactacao, verificacao: v });
}
