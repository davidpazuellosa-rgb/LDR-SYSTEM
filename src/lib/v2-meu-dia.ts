// Dados do "Meu dia" da V2 e da faixa de metas. Só leitura.
import { prisma } from "@/lib/prisma";
import { buildMinhasMetas } from "@/lib/minhas-metas";
import { ensureMetaTable } from "@/lib/meta";
import { ensureContactFillTable } from "@/lib/contact-fill";
import { REQUIRED_FIELDS, REQUIRED_SELECT } from "@/lib/completude";
import { valorConta } from "@/lib/valor-conta";
import { ufSigla } from "@/lib/uf";
import { cached } from "@/lib/mini-cache";
import type { FaixaMeta } from "@/components/v2/FaixaMetas";

export const ROTULO_CAMPO: Record<string, string> = {
  cidade: "cidade", estado: "estado", telefonePrefeitura: "telefone", emailInstitucional: "e-mail",
  nomePrefeito: "nome do responsável", whatsapp: "WhatsApp", siteOficial: "site",
};

// Metas ativas da pessoa (faixa do topo e Meu dia). Cache curto: o layout roda a cada página.
// Não marca "meta vista" (isso continua sendo abrir Minhas metas). Falha = sem metas.
export async function metasAtivas(userId: string): Promise<FaixaMeta[]> {
  try {
    return await cached(`v2:faixa:${userId}`, 30000, async () => {
      const { ativas } = await buildMinhasMetas(userId, { marcarVistoAoAbrir: false });
      return ativas.map((a) => ({ id: a.id, prazo: a.prazo, tipo: a.tipo, rotulo: a.rotulo, feito: a.feito, alvo: a.alvo, esperado: a.esperado, status: a.status }));
    });
  } catch (e) {
    console.error("[v2] metas ativas falharam:", (e as Error).message);
    return [];
  }
}

export type ProximaLinha = { id: string; baseId: string; baseNome: string; cidade: string; uf: string; faltam: string[] };

// Linhas da carteira da pessoa (bases e estados das metas de preenchimento) que ainda não estão
// completas, na ordem da planilha. Linhas sem cidade (em branco) ficam de fora.
export function faltandoNa(c: Record<string, string | null>): string[] {
  return REQUIRED_FIELDS.filter((f) => !valorConta(c[f])).map((f) => ROTULO_CAMPO[f] || f);
}

export async function proximasLinhas(userId: string, limite = 5): Promise<{ lista: ProximaLinha[]; incompletas: number }> {
  await ensureMetaTable();
  const metas = await prisma.meta.findMany({ where: { userId, tipo: "preenchimento", baseId: { not: null } }, select: { baseId: true, estado: true } });
  if (metas.length === 0) return { lista: [], incompletas: 0 };
  const lista: ProximaLinha[] = [];
  let incompletas = 0;
  const vistos = new Set<string>();
  for (const m of metas.slice(0, 6)) {
    const base = await prisma.base.findUnique({ where: { id: m.baseId! }, select: { id: true, name: true } });
    if (!base) continue;
    const linhas = await prisma.contact.findMany({
      where: { baseId: base.id, deletedAt: null, cidade: { not: null } },
      select: { id: true, ...REQUIRED_SELECT },
      orderBy: [{ ordem: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      take: 3000,
    });
    for (const c of linhas) {
      if (vistos.has(c.id)) continue;
      if (m.estado && m.estado !== "*" && ufSigla(c.estado) !== m.estado) continue;
      const faltam = faltandoNa(c as unknown as Record<string, string | null>);
      if (faltam.length === 0 || !valorConta(c.cidade)) continue;
      vistos.add(c.id);
      incompletas++;
      if (lista.length < limite) lista.push({ id: c.id, baseId: base.id, baseNome: base.name, cidade: c.cidade || "", uf: ufSigla(c.estado), faltam });
    }
  }
  return { lista, incompletas };
}

// Linhas concluídas pela pessoa por dia nos últimos 7 dias (o de hoje parcial), no fuso de Brasília.
export async function ultimos7Dias(userId: string, agora = new Date()): Promise<{ dia: string; n: number }[]> {
  await ensureContactFillTable();
  const desde = new Date(agora.getTime() - 7 * 864e5);
  const fills = await prisma.contactFill.findMany({ where: { preenchidoPorId: userId, concluidoEm: { gte: desde } }, select: { concluidoEm: true } });
  return contarPorDia(fills.map((f) => f.concluidoEm), agora);
}

const diaBR = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d); // AAAA-MM-DD
export function contarPorDia(datas: Date[], agora: Date): { dia: string; n: number }[] {
  const dias = Array.from({ length: 7 }, (_, i) => diaBR(new Date(agora.getTime() - (6 - i) * 864e5)));
  const n = new Map(dias.map((d) => [d, 0]));
  for (const d of datas) {
    const k = diaBR(d);
    if (n.has(k)) n.set(k, (n.get(k) || 0) + 1);
  }
  return dias.map((dia) => ({ dia, n: n.get(dia) || 0 }));
}

export function saudacao(agora = new Date()): string {
  const h = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).format(agora));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}
