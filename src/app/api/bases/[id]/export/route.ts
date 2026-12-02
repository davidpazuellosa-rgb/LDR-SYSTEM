import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/guard";
import { resolveBaseColumns } from "@/lib/base-columns";
import { ensureContactCustomTable } from "@/lib/custom-columns";
import { ensureContactOrdemColuna } from "@/lib/contact-ordem";
import { regiaoEfetiva } from "@/lib/completude";
import { PAGINA_COL } from "@/lib/base-abas";
import { buildBaseCsv, type ExportRow } from "@/lib/base-export";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";

export const dynamic = "force-dynamic";

// Exporta os contatos da base em CSV. Somente quem tem permissão (admin).
//
// O CSV é o espelho da planilha: as colunas saem de resolveBaseColumns (a MESMA
// função que a grade usa), então colunas personalizadas, rótulos renomeados,
// ordem e ocultas vêm exatamente como o usuário vê. Coluna nova criada na tela
// entra no CSV sozinha — não existe mais lista de colunas duplicada aqui.
//
// Query opcional (o botão da planilha manda a visão ativa):
//   ?uf=PR        -> só a aba daquela UF (__no_uf__ = linhas sem estado)
//   ?regiao=Norte -> só aquela região (quando a tela foi aberta por um card)
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, deny } = await requirePermission("data.export");
  if (deny) return deny;

  const { id } = await params;
  const url = new URL(req.url);
  const uf = (url.searchParams.get("uf") || "").trim();
  const regiao = (url.searchParams.get("regiao") || "").trim();
  const pagina = (url.searchParams.get("pagina") || "").trim();

  // Mesma ordem de linhas da planilha: o "Classificar A→Z/Z→A" compartilhado
  // (Contact.ordem); quem nunca foi ordenado cai no fim, por data de criação.
  await ensureContactOrdemColuna();
  const base = await prisma.base.findUnique({
    where: { id },
    include: {
      contacts: {
        where: { deletedAt: null },
        orderBy: [{ ordem: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      },
    },
  });
  if (!base) return NextResponse.json({ error: "Base não encontrada" }, { status: 404 });

  // Filtros da visão ativa (mesma regra da grade e da página).
  const ufDe = (v: string | null) => (v || "").trim().toUpperCase() || "__no_uf__";
  const regiaoDe = (v: string | null) => regiaoEfetiva(v, base.name);
  let rows = base.contacts;
  if (regiao) rows = rows.filter((c) => regiaoDe(c.regiao) === regiao);
  if (uf) rows = rows.filter((c) => ufDe(c.estado) === uf.toUpperCase() || ufDe(c.estado) === uf);
  // Página livre (?pagina=Nome): só as linhas atribuídas a ela.
  if (pagina) {
    await ensureContactCustomTable();
    const naPagina = new Set(
      (await prisma.contactCustomValue.findMany({ where: { colKey: PAGINA_COL, valor: pagina, contactId: { in: rows.map((c) => c.id) } }, select: { contactId: true } })).map((v) => v.contactId)
    );
    rows = rows.filter((c) => naPagina.has(c.id));
  }

  const headersJson = base.headers as Record<string, unknown> | null;
  let cols = resolveBaseColumns(headersJson);
  // Colunas escolhidas no popup de exportação (?cols=a,b,c — chaves da grade). Sem o
  // parâmetro, exporta todas (compatível com links antigos). Mantém a ordem da planilha.
  const escolhidas = url.searchParams.get("cols");
  if (escolhidas !== null) {
    const set = new Set(escolhidas.split(",").map((s) => s.trim()).filter(Boolean));
    cols = cols.filter((c) => set.has(c.key));
  }
  const comSituacao = url.searchParams.get("situacao") !== "0";

  // Valores das colunas personalizadas (tabela própria, fora de Contact).
  await ensureContactCustomTable();
  const customValues = new Map<string, Record<string, string>>();
  if (cols.some((c) => c.kind === "custom") && rows.length) {
    const vals = await prisma.contactCustomValue.findMany({
      where: { contactId: { in: rows.map((c) => c.id) } },
      select: { contactId: true, colKey: true, valor: true },
    });
    for (const v of vals) {
      const atual = customValues.get(v.contactId) || {};
      atual[v.colKey] = v.valor ?? "";
      customValues.set(v.contactId, atual);
    }
  }

  const csv = buildBaseCsv({
    cols,
    rows: rows as unknown as ExportRow[],
    customValues: Object.fromEntries(customValues),
    comSituacao,
  });

  const slug = (s: string) => s.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "");
  const sufixo = [regiao && slug(regiao), uf && slug(uf)].filter(Boolean).join("_");
  const filename = slug(base.name) + (sufixo ? `_${sufixo}` : "") + ".csv";
  await registrarAuditoria({ ...atorDaSessao(session), acao: "exportacao", alvoTipo: "planilha", alvoId: id, alvoNome: base.name, detalhes: { arquivo: filename, linhas: rows.length, uf: uf || null, regiao: regiao || null } }, req);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
