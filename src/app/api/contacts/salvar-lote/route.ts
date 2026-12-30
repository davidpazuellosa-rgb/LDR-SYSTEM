import { NextResponse, after } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/guard";
import { CONTACT_FIELD_KEYS } from "@/lib/contact-fields";
import { REQUIRED_FIELDS } from "@/lib/completude";
import { atualizarConclusao, linhaCompleta } from "@/lib/contact-fill";
import { registrarCelulasLote } from "@/lib/auditoria";
import { ensureBaseEventoTable } from "@/lib/base-eventos";
import { ensureContactCustomTable } from "@/lib/custom-columns";
import { parseCustomCols } from "@/lib/base-columns";
import { valorValidoNaLista } from "@/lib/coluna-lista";
import { ehColunaValidacao } from "@/lib/validacao";
import { estadoDaCelula } from "@/lib/uf";

export const dynamic = "force-dynamic";

// Gravação EM LOTE (colar, limpar, desfazer, edição em massa). Antes a tela mandava um pedido
// por linha, todos de uma vez: 1.777 pedidos simultâneos numa edição em massa enchiam a fila do
// banco e a equipe inteira esperava. Aqui: um pedido por bloco, gravado numa transação, histórico
// num INSERT só e o crédito recalculado com pouca concorrência.
const MAX_ITENS = 500;
const HISTORICO_LIMITE = 7; // mesmo rodízio da edição de uma célula
const NATIVAS = new Set<string>(CONTACT_FIELD_KEYS);
const REGUA = new Set<string>(REQUIRED_FIELDS);

type Item = { id: string; key: string; valor: string | null };
type Falha = { id: string; key: string; erro: string };

async function emSerie<T>(itens: T[], n: number, fn: (x: T) => Promise<unknown>) {
  for (let i = 0; i < itens.length; i += n) await Promise.all(itens.slice(i, i + n).map(fn));
}

export async function POST(req: Request) {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  const meId = session?.user?.id || null;

  const body = await req.json().catch(() => ({}));
  const brutos: unknown[] = Array.isArray(body?.itens) ? body.itens : [];
  if (!brutos.length) return NextResponse.json({ ok: true, falhas: [] });
  if (brutos.length > MAX_ITENS) return NextResponse.json({ error: `No máximo ${MAX_ITENS} células por pedido.` }, { status: 400 });
  const itens: Item[] = brutos
    .map((b) => b as { id?: unknown; key?: unknown; valor?: unknown })
    .map((b) => ({ id: String(b.id || ""), key: String(b.key || "").slice(0, 40), valor: b.valor == null ? null : String(b.valor).trim() || null }))
    .filter((i) => i.id && i.key);

  const ids = [...new Set(itens.map((i) => i.id))];
  const contatos = await prisma.contact.findMany({ where: { id: { in: ids } } });
  const porId = new Map(contatos.map((c) => [c.id, c]));
  const baseIds = [...new Set(contatos.map((c) => c.baseId))];
  const bases = await prisma.base.findMany({ where: { id: { in: baseIds } }, select: { id: true, headers: true } });
  const colsDaBase = new Map(bases.map((b) => [b.id, parseCustomCols(b.headers as Record<string, unknown> | null)]));

  // Validação igual às rotas de uma célula.
  const falhas: Falha[] = [];
  const validos: Item[] = [];
  for (const i of itens) {
    const c = porId.get(i.id);
    if (!c) { falhas.push({ ...i, erro: "Linha não encontrada." }); continue; }
    if (c.deletedAt) { falhas.push({ ...i, erro: "Esta linha foi excluída. Recarregue a página." }); continue; }
    if (NATIVAS.has(i.key)) {
      if (i.key === "estado" && i.valor) {
        const e = estadoDaCelula(i.valor);
        if (!e.ok) { falhas.push({ ...i, erro: "Estado inválido: use a sigla da UF (ex.: SE) ou o nome do estado." }); continue; }
      }
      validos.push(i);
      continue;
    }
    const col = colsDaBase.get(c.baseId)?.find((x) => x.key === i.key);
    if (ehColunaValidacao(col)) { falhas.push({ ...i, erro: "A coluna Validado é gravada célula a célula." }); continue; }
    if (i.valor && col?.tipo === "lista" && !valorValidoNaLista(col.opcoes, i.valor)) { falhas.push({ ...i, erro: "Valor fora da lista dessa coluna." }); continue; }
    validos.push(i);
  }
  if (!validos.length) return NextResponse.json({ ok: true, falhas });

  await ensureContactCustomTable();
  // Valores de antes (histórico) e se a linha estava completa (crédito: só ganha quem completa).
  const custIds = [...new Set(validos.filter((i) => !NATIVAS.has(i.key)).map((i) => i.id))];
  const antesCust = custIds.length
    ? await prisma.contactCustomValue.findMany({ where: { contactId: { in: custIds } }, select: { contactId: true, colKey: true, valor: true } })
    : [];
  const valorCust = new Map(antesCust.map((v) => [`${v.contactId}|${v.colKey}`, v.valor]));
  const afetaConclusao = [...new Set(validos.filter((i) => REGUA.has(i.key) || !NATIVAS.has(i.key)).map((i) => i.id))];
  const antesCompleta = new Map<string, boolean>();
  if (meId) await emSerie(afetaConclusao, 8, async (id) => { antesCompleta.set(id, await linhaCompleta(id)); });

  const historico: { baseId: string | null; contactId: string; campo: string; de: string | null; para: string | null }[] = [];
  const porContato = new Map<string, Record<string, string | null>>();
  for (const i of validos.filter((x) => NATIVAS.has(x.key))) {
    porContato.set(i.id, { ...(porContato.get(i.id) || {}), [i.key]: i.valor });
    const c = porId.get(i.id)! as unknown as Record<string, string | null>;
    historico.push({ baseId: porId.get(i.id)!.baseId, contactId: i.id, campo: i.key, de: c[i.key] ?? null, para: i.valor });
  }
  const custom = validos.filter((x) => !NATIVAS.has(x.key));
  for (const i of custom) historico.push({ baseId: porId.get(i.id)!.baseId, contactId: i.id, campo: i.key, de: valorCust.get(`${i.id}|${i.key}`) ?? null, para: i.valor });

  // Grava tudo do bloco numa transação só.
  await prisma.$transaction([
    ...[...porContato].map(([id, data]) => prisma.contact.update({ where: { id }, data })),
    ...custom.map((i) => prisma.contactCustomValue.upsert({
      where: { contactId_colKey: { contactId: i.id, colKey: i.key } },
      create: { contactId: i.id, colKey: i.key, valor: i.valor },
      update: { valor: i.valor },
    })),
  ]);

  // O valor JÁ ESTÁ SALVO: histórico e crédito rodam DEPOIS de responder (after); uma falha neles não
  // vira "erro" para a tela.
  after(async () => {
  try {
    await registrarCelulasLote(meId, historico);
    // Histórico da base (desfazer pelo painel): guarda só as últimas edições, como a edição de uma célula.
    if (meId) {
      await ensureBaseEventoTable();
      const autor = await prisma.user.findUnique({ where: { id: meId }, select: { name: true, email: true } });
      const porBaseContato = new Map<string, typeof historico>();
      for (const h of historico) if ((h.de ?? "") !== (h.para ?? "") && NATIVAS.has(h.campo)) porBaseContato.set(h.contactId, [...(porBaseContato.get(h.contactId) || []), h]);
      const ultimos = [...porBaseContato.values()].slice(-HISTORICO_LIMITE);
      if (ultimos.length) {
        await prisma.baseEvento.createMany({
          data: ultimos.map((hs) => {
            const c = porId.get(hs[0].contactId)!;
            const campos = hs.map((h) => ({ campo: h.campo, de: h.de, para: h.para }));
            return {
              baseId: c.baseId, tipo: "cell_edit", usuarioId: meId, usuarioNome: autor?.name ?? autor?.email ?? null,
              detalhes: { cidade: c.cidade, estado: c.estado, campos } as Prisma.InputJsonValue,
              snapshot: { kind: "cell_edit", contactId: c.id, fields: hs.map((h) => ({ campo: h.campo, oldValue: h.de })) } as unknown as Prisma.InputJsonValue,
            };
          }),
        });
        for (const baseId of new Set(ultimos.map((hs) => porId.get(hs[0].contactId)!.baseId))) {
          const extras = await prisma.baseEvento.findMany({ where: { baseId, tipo: "cell_edit" }, orderBy: { criadoEm: "desc" }, select: { id: true }, skip: HISTORICO_LIMITE });
          if (extras.length) await prisma.baseEvento.deleteMany({ where: { id: { in: extras.map((e) => e.id) } } });
        }
      }
      // Crédito de preenchimento: poucas linhas por vez, para não ocupar o banco da equipe toda.
      await emSerie(afetaConclusao, 4, (id) => atualizarConclusao(id, meId, antesCompleta.get(id)));
    }
  } catch (e) {
    console.error("lote: valores salvos, mas falhou histórico/crédito", e);
  }
  });

  return NextResponse.json({ ok: true, falhas });
}
