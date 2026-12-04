// Fila de correções (telefones marcados como incorretos), igual para a V1 e a V2.
//  - Só campanhas ATIVAS (a lista "Sem campanha" é carregada só quando pedida: são milhares).
//  - Pré-vendedor vê só a fila do PROPRIETÁRIO vinculado a ele; sem vínculo, nada.
//  - Só os campos que a tela usa (antes iam ~5 MB por carregamento).
import { prisma } from "@/lib/prisma";
import { currentRole } from "@/lib/current-role";
import { getProprietarioDoUsuario } from "@/lib/user-proprietario";
import { isCampanhaAtiva } from "@/lib/campanhas";

export const SEM_CAMPANHA_ROTULO = "Sem campanha";

export type ItemFila = {
  id: string;
  oldValue: string | null;
  reason: string | null;
  contact: { id: string; cidade: string | null; estado: string | null; nomePrefeito: string | null; campanha: string | null; regiao: string | null; proprietario: string | null };
};

const SELECT = {
  id: true, oldValue: true, reason: true,
  contact: { select: { id: true, cidade: true, estado: true, nomePrefeito: true, campanha: true, regiao: true, proprietario: true } },
} as const;

export async function carregarFilaCorrecoes(
  session: Parameters<typeof currentRole>[0],
  opts: { semCampanha: boolean; rotuloSem?: string },
): Promise<{ pending: ItemFila[]; semCampanha: number; prevendedor: boolean; semVinculo: boolean }> {
  const u = (session as { user?: { id?: string } } | null)?.user;
  const prevendedor = (await currentRole(session)) === "prevendedor";
  const proprietario = prevendedor ? await getProprietarioDoUsuario(u?.id || "") : null;
  const semVinculo = prevendedor && !proprietario;
  if (semVinculo) return { pending: [], semCampanha: 0, prevendedor, semVinculo };

  const ondeSem = { OR: [{ campanha: null }, { campanha: "" }, { campanha: "-" }] };
  const escopoProp = proprietario ? { proprietario } : {};
  if (opts.semCampanha) {
    const rows = await prisma.correction.findMany({
      where: { status: "pending", contact: { is: { ...ondeSem, ...escopoProp } } },
      orderBy: { createdAt: "desc" },
      select: SELECT,
    });
    const pending = rows.map((r) => ({ ...r, contact: { ...r.contact, campanha: opts.rotuloSem ?? SEM_CAMPANHA_ROTULO, regiao: r.contact.regiao?.trim() || "Sem região" } }));
    return { pending, semCampanha: pending.length, prevendedor, semVinculo };
  }
  const semCampanha = await prisma.correction.count({ where: { status: "pending", contact: { is: { ...ondeSem, ...escopoProp } } } });
  const nomes = (await prisma.contact.findMany({ where: { campanha: { not: null } }, select: { campanha: true }, distinct: ["campanha"] }))
    .map((c) => c.campanha as string)
    .filter((c) => isCampanhaAtiva(c));
  const pending = nomes.length === 0 ? [] : await prisma.correction.findMany({
    where: { status: "pending", contact: { is: { campanha: { in: nomes }, ...escopoProp } } },
    orderBy: { createdAt: "desc" },
    select: SELECT,
  });
  return { pending, semCampanha, prevendedor, semVinculo };
}
