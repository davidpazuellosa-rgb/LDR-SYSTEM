// Bases de Dados (V2): cada planilha com área, % completas (mesma régua da V1: colunas visíveis +
// personalizadas, linhas em branco não contam), % atualizadas (linha confirmada dentro da janela),
// quem está nela agora e a última edição. Agrupadas por órgão.
import { prisma } from "@/lib/prisma";
import { cachedSWR } from "@/lib/mini-cache";
import { isCompleteVisivel, customsCompletos, isRowVazia, tipoOrgao, regiaoDoNomeDaBase, linhaDaRegiao, type ReqRow } from "@/lib/completude";
import { parseCustomCols, ensureContactCustomTable } from "@/lib/custom-columns";
import { parseHiddenCols } from "@/lib/base-columns";
import { peersOf } from "@/lib/realtime-hub";
import { ensureAreas, janelaMeses } from "@/lib/v2-areas";

export type PlanilhaV2 = {
  id: string; nome: string; orgao: string; regiao: string; areaId: string | null;
  linhas: number; completas: number; atualizadas: number; editadaEm: string | null; agora: { id: string; nome: string }[];
};

type Linha = ReqRow & { id: string; baseId: string; updatedAt: Date; regiao: string | null };

export async function planilhasV2(): Promise<{ planilhas: PlanilhaV2[]; janela: number }> {
  const dados = await cachedSWR("v2:bases", 15000, 60000, async () => {
    await ensureAreas();
    const janela = await janelaMeses();
    const desde = new Date(Date.now() - janela * 30.44 * 864e5);
    const [bases, linhas, revisadas, areas] = await Promise.all([
      prisma.base.findMany({ select: { id: true, name: true, headers: true } }),
      prisma.contact.findMany({
        where: { deletedAt: null },
        select: { id: true, baseId: true, updatedAt: true, cidade: true, estado: true, regiao: true, telefonePrefeitura: true, emailInstitucional: true, nomePrefeito: true, whatsapp: true, siteOficial: true },
      }) as Promise<Linha[]>,
      prisma.$queryRaw<{ contactId: string }[]>`SELECT "contactId" FROM "LinhaRevisada" WHERE "revisadoEm" >= ${desde}`,
      prisma.$queryRaw<{ baseId: string; areaId: string }[]>`SELECT "baseId","areaId" FROM "BaseArea"`,
    ]);
    const ocultas = new Map(bases.map((b) => [b.id, new Set(parseHiddenCols(b.headers as Record<string, unknown> | null))]));
    const chaves = new Map(bases.map((b) => [b.id, parseCustomCols(b.headers as Record<string, unknown> | null).filter((c) => c.sistema !== "validacao").map((c) => c.key).filter((k) => !ocultas.get(b.id)!.has(k))]));
    const custom = new Map<string, Record<string, string>>();
    if ([...chaves.values()].some((k) => k.length)) {
      await ensureContactCustomTable();
      for (const r of await prisma.contactCustomValue.findMany({ select: { contactId: true, colKey: true, valor: true } })) {
        const m = custom.get(r.contactId) ?? {};
        m[r.colKey] = r.valor ?? "";
        custom.set(r.contactId, m);
      }
    }
    const regiaoDe = new Map(bases.map((b) => [b.id, regiaoDoNomeDaBase(b.name)]));
    const rev = new Set(revisadas.map((r) => r.contactId));
    const areaDe = new Map(areas.map((a) => [a.baseId, a.areaId]));
    const agg = new Map(bases.map((b) => [b.id, { linhas: 0, completas: 0, atualizadas: 0, editada: 0 }]));
    for (const c of linhas) {
      const a = agg.get(c.baseId);
      if (!a || !linhaDaRegiao(c.regiao, regiaoDe.get(c.baseId))) continue; // conta o que a tela mostra
      if (isRowVazia(c as unknown as Record<string, unknown>, custom.get(c.id))) continue;
      a.linhas++;
      if (isCompleteVisivel(c, ocultas.get(c.baseId) ?? []) && customsCompletos(chaves.get(c.baseId) ?? [], custom.get(c.id))) a.completas++;
      if (rev.has(c.id)) a.atualizadas++;
      a.editada = Math.max(a.editada, c.updatedAt.getTime());
    }
    const planilhas = bases.map((b) => {
      const a = agg.get(b.id)!;
      return {
        id: b.id, nome: b.name, orgao: tipoOrgao(b.name), regiao: regiaoDoNomeDaBase(b.name) ?? (b.name.split(" - ")[1]?.trim() || b.name),
        areaId: areaDe.get(b.id) ?? null, linhas: a.linhas, completas: a.completas, atualizadas: a.atualizadas,
        editadaEm: a.editada ? new Date(a.editada).toISOString() : null,
      };
    });
    return { planilhas, janela };
  });
  // Presença muda a todo instante: fora do cache.
  return { janela: dados.janela, planilhas: dados.planilhas.map((p) => ({ ...p, agora: peersOf(p.id).map((x) => ({ id: x.id, nome: x.nome })) })) };
}

export const situacaoPct = (pct: number) => (pct >= 60 ? "quase" : pct >= 30 ? "andamento" : "iniciando");
