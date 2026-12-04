import { NextResponse } from "next/server";
import { requireUser, requireAdmin } from "@/lib/guard";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";
import { areasComPct, criarArea, reordenarAreas, gravarConfig, definirAreaDaBase, basesComArea, conferirVez, JANELAS } from "@/lib/v2-areas";

export const dynamic = "force-dynamic";

// Fila de áreas (todos veem; o Meu dia mostra a área da vez). ?bases=1 traz a classificação (admin).
export async function GET(req: Request) {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  const r = await areasComPct();
  if (new URL(req.url).searchParams.get("bases") === "1" && session?.user?.role === "admin") return NextResponse.json({ ...r, bases: await basesComArea() });
  return NextResponse.json(r);
}

// Admin: { ordem: [ids] } | { nova: { nome, metaPct } } | { janela: 3|6|12 } | { base: { id, areaId|null } }
export async function PATCH(req: Request) {
  const { session, deny } = await requireAdmin();
  if (deny) return deny;
  const b = await req.json().catch(() => ({}));
  const ator = atorDaSessao(session);
  if (Array.isArray(b?.ordem)) await reordenarAreas(b.ordem.filter((x: unknown) => typeof x === "string"));
  else if (b?.nova) {
    const nome = String(b.nova.nome || "").trim().slice(0, 60);
    const meta = Math.round(Number(b.nova.metaPct));
    if (!nome || !(meta >= 1 && meta <= 100)) return NextResponse.json({ error: "Dê um nome e uma meta entre 1 e 100%." }, { status: 400 });
    await criarArea(nome, meta);
  } else if (b?.janela !== undefined) {
    if (!(JANELAS as readonly number[]).includes(Number(b.janela))) return NextResponse.json({ error: "Janela inválida." }, { status: 400 });
    await gravarConfig("janela_meses", String(Number(b.janela)));
  } else if (b?.base?.id) {
    await definirAreaDaBase(String(b.base.id), b.base.areaId ? String(b.base.areaId) : null);
  } else return NextResponse.json({ error: "Nada para mudar." }, { status: 400 });
  await registrarAuditoria({ ...ator, acao: "metas.areas", alvoTipo: "areas", alvoNome: "Metas por área", detalhes: { mudanca: Object.keys(b || {})[0] } }, req);
  await conferirVez();
  return NextResponse.json({ ...(await areasComPct()), bases: await basesComArea() });
}
