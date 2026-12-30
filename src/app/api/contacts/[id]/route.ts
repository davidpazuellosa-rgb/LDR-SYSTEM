import { NextResponse, after } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser, requirePermission } from "@/lib/guard";
import { CONTACT_FIELD_KEYS } from "@/lib/contact-fields";
import { REQUIRED_FIELDS } from "@/lib/completude";
import { atualizarConclusao, linhaCompleta } from "@/lib/contact-fill";
import { registrarCelulas } from "@/lib/auditoria";
import { ensureBaseEventoTable } from "@/lib/base-eventos";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";
import { estadoDaCelula } from "@/lib/uf";

// Quantas edições de célula o histórico guarda por base (rodízio).
const HISTORICO_LIMITE = 7;

// Edição inline de um contato (formato planilha).
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  const meId = session?.user?.id || null;

  const { id } = await params;
  const body = await req.json().catch(() => ({}));

  const data: Record<string, unknown> = {};
  for (const key of CONTACT_FIELD_KEYS) {
    // Sem espaço/quebra de linha sobrando no começo e no fim (vêm ao copiar de site/planilha).
    if (key in body) data[key] = body[key] ? String(body[key]).trim() || null : null;
  }
  // Estado decide a aba da linha: só entra UF (sigla ou nome, gravado como sigla). Um site ou
  // texto solto no Estado jogava a linha para uma aba nova ("HT", "Sem UF") e ela sumia da tela.
  if (typeof data.estado === "string") {
    const e = estadoDaCelula(data.estado);
    if (!e.ok) return NextResponse.json({ error: "Estado inválido: use a sigla da UF (ex.: SE) ou o nome do estado." }, { status: 400 });
    // Grava como veio (só aparado): muitas planilhas usam o nome ("Bahia") e outras a sigla ("BA");
    // a planilha já manda no formato que a aba usa. Aqui só se barra o que não é estado.
    data.estado = data.estado.trim() || null;
  }
  // Formatação por célula (estilo planilha)
  if ("formats" in body) data.formats = body.formats ?? null;

  // Valores ANTES da edição (para o histórico antigo→novo + desfazer) e se a linha estava completa
  // (crédito: só ganha quem completa) — as duas leituras ao mesmo tempo.
  const changedKeys = CONTACT_FIELD_KEYS.filter((k) => k in data);
  const touchedRequired = REQUIRED_FIELDS.some((f) => f in data);
  const [before, antesCompleta] = await Promise.all([
    prisma.contact.findUnique({ where: { id } }),
    touchedRequired && meId ? linhaCompleta(id) : Promise.resolve(undefined),
  ]);
  if (!before) return NextResponse.json({ error: "Contato não encontrado" }, { status: 404 });
  // Linha excluída (por um colega ou por uma importação): avisa em vez de "salvar" num lugar que ninguém vê.
  if (before.deletedAt) return NextResponse.json({ error: "Esta linha foi excluída. Recarregue a página." }, { status: 409 });

  const contact = await prisma.contact.update({ where: { id }, data });

  // O valor JÁ ESTÁ SALVO. Histórico e crédito rodam DEPOIS de responder (after): a tela não espera
  // por eles, e uma falha neles não vira "erro" para quem digitou. Fica no log do servidor.
  const u = session?.user as { name?: string | null; email?: string | null } | undefined;
  const autorNome = u?.name ?? u?.email ?? null;
  after(async () => {
    try {
      const beforeRec = before as unknown as Record<string, string | null>;
      const mudancas = changedKeys.map((campo) => ({ campo, de: beforeRec[campo] ?? null, para: (data[campo] as string | null) ?? null }));
      // Trilha de auditoria (90 dias): quem mudou o quê, antes e depois.
      await registrarCelulas(before.baseId, id, meId, mudancas);
      // Histórico de edição de célula (rodízio: guarda só as últimas N por base).
      const changes = mudancas.filter((ch) => (ch.de ?? "") !== (ch.para ?? ""));
      if (meId && changes.length > 0) {
        await ensureBaseEventoTable();
        await prisma.baseEvento.create({
          data: {
            baseId: before.baseId,
            tipo: "cell_edit",
            usuarioId: meId,
            usuarioNome: autorNome,
            detalhes: { cidade: before.cidade, estado: before.estado, campos: changes } as Prisma.InputJsonValue,
            snapshot: { kind: "cell_edit", contactId: id, fields: changes.map((c) => ({ campo: c.campo, oldValue: c.de })) } as unknown as Prisma.InputJsonValue,
          },
        });
        await prisma.$executeRaw`DELETE FROM "BaseEvento" WHERE "id" IN (SELECT "id" FROM "BaseEvento" WHERE "baseId" = ${before.baseId} AND "tipo" = 'cell_edit' ORDER BY "criadoEm" DESC OFFSET ${HISTORICO_LIMITE})`;
      }
      // Se um campo da régua mudou, atualiza o registro de conclusão (quem completou e quando).
      if (touchedRequired && meId) await atualizarConclusao(id, meId, antesCompleta);
    } catch (e) {
      console.error("contato: valor salvo, mas falhou histórico/crédito", id, e);
    }
  });

  return NextResponse.json(contact);
}

// Exclusão REVERSÍVEL (soft delete): marca deletedAt. A linha some das listagens,
// mas pode ser restaurada (desfazer) pelo endpoint /restore.
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, deny } = await requirePermission("contacts.delete");
  if (deny) return deny;

  const { id } = await params;
  const c = await prisma.contact.update({ where: { id }, data: { deletedAt: new Date() }, select: { baseId: true, cidade: true } });
  await registrarAuditoria({ ...atorDaSessao(session), acao: "exclusao.contato", alvoTipo: "contato", alvoId: id, alvoNome: c.cidade, detalhes: { planilhaId: c.baseId } }, req);
  return NextResponse.json({ ok: true });
}
