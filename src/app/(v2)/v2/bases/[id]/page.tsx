import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { currentRole } from "@/lib/current-role";
import { isAdmin } from "@/lib/permissions";
import { podePessoa } from "@/lib/permissoes-pessoa";
import { tipoOrgao, regiaoDoNomeDaBase, linhaDaRegiao } from "@/lib/completude";
import { ensureContactCustomTable, parseCustomCols } from "@/lib/custom-columns";
import { validacaoAtiva } from "@/lib/validacao";
import { parseColOrder, parseHeaderLabels, parseHiddenCols, parseDeletedCols } from "@/lib/base-columns";
import { ensureContactOrdemColuna, parseSortBy } from "@/lib/contact-ordem";
import { parseAbas, parsePaginas } from "@/lib/base-abas";
import { garantirLinhasIniciais } from "@/lib/linhas-iniciais";
import { CONTACT_FIELD_KEYS } from "@/lib/contact-fields";
import PlanilhaV2 from "@/components/v2/PlanilhaV2";
import NotasLinha from "@/components/v2/NotasLinha";
import type { CellFmt, Mescla } from "@/components/v2/planilha";

export const dynamic = "force-dynamic";

// Planilha na V2 (tela da maquete). Mesmos dados e APIs da V1; a tela é toda nova.
export default async function PlanilhaV2Pagina({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ regiao?: string }> }) {
  const { id } = await params;
  const { regiao: pedida } = await searchParams;
  const session = await auth();
  const papel = (await currentRole(session)) || "ldr";
  if (papel === "prevendedor") redirect("/v2");
  const me = { id: (session?.user as { id?: string } | undefined)?.id || "", nome: session?.user?.name || session?.user?.email || "Usuário" };

  await ensureContactOrdemColuna();
  // Sem ?regiao=, vale a região do nome da planilha (como a V1, que sempre abre filtrada pelo card):
  // há planilha "- Centro-Oeste" guardando também linhas do Norte, que não podem aparecer nela.
  const alvo = await prisma.base.findUnique({ where: { id }, select: { name: true } });
  if (!alvo) notFound();
  const regiao = pedida ?? regiaoDoNomeDaBase(alvo.name);
  await garantirLinhasIniciais(id, { regiao: regiao ?? null, createdById: me.id || null });
  const base = await prisma.base.findUnique({
    where: { id },
    include: { contacts: { where: { deletedAt: null }, orderBy: [{ ordem: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] } },
  });
  if (!base) notFound();

  const rows = base.contacts.filter((c) => linhaDaRegiao(c.regiao, regiao));
  const headers = ((base.headers as Record<string, unknown> | null) || {}) as Record<string, unknown>;

  await ensureContactCustomTable();
  const custom: Record<string, Record<string, string>> = {};
  if (rows.length) {
    for (const cv of await prisma.contactCustomValue.findMany({ where: { contactId: { in: rows.map((c) => c.id) } }, select: { contactId: true, colKey: true, valor: true } })) {
      (custom[cv.contactId] ||= {})[cv.colKey] = cv.valor ?? "";
    }
  }
  const linhas = rows.map((c) => {
    const l: Record<string, string | null> = { id: c.id, status: c.status ?? null };
    for (const k of CONTACT_FIELD_KEYS) l[k] = ((c as unknown as Record<string, unknown>)[k] as string | null) ?? null;
    return l as { id: string } & Record<string, string | null>;
  });
  const formatos = Object.fromEntries(rows.map((c) => [c.id, ((c.formats as Record<string, CellFmt> | null) || {})]));
  const salvoEm = rows.reduce<Date | null>((m, c) => (!m || c.updatedAt > m ? c.updatedAt : m), null);
  const orgao = tipoOrgao(base.name);

  return (
    <>
      <PlanilhaV2
        baseId={base.id}
        nome={regiaoDoNomeDaBase(base.name) ? `${orgao} · ${regiaoDoNomeDaBase(base.name)}` : base.name}
        orgao={orgao}
        regiao={regiao}
        me={me}
        linhasIniciais={linhas}
        customIniciais={custom}
        formatosIniciais={formatos}
        colunas={parseCustomCols(headers)}
        rotulos={parseHeaderLabels(headers)}
        ordem={parseColOrder(headers)}
        ocultas={parseHiddenCols(headers)}
        excluidas={parseDeletedCols(headers)}
        abas={parseAbas(headers)}
        paginas={parsePaginas(headers)}
        validar={validacaoAtiva(headers)}
        ordenadoPor={parseSortBy(headers)}
        salvoEm={salvoEm?.toISOString() ?? null}
        mesclas={(Array.isArray(headers.__merges__) ? headers.__merges__ : []) as Mescla[]}
        pode={{ admin: isAdmin(papel), importar: await podePessoa(me.id, papel, "data.import"), exportar: await podePessoa(me.id, papel, "data.export"), excluir: await podePessoa(me.id, papel, "contacts.delete") }}
      />
      <NotasLinha meId={me.id} semBotao />
    </>
  );
}
