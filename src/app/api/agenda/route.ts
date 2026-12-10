import { NextResponse } from "next/server";
import { requireUser } from "@/lib/guard";
import { fetchOwners, fetchAllMeetings, enrichMeetings } from "@/lib/agenda";
import { cachedSWR, invalidarCache } from "@/lib/mini-cache";

export const dynamic = "force-dynamic";
async function buscarAgenda(token: string) {
  const [owners, meetings] = await Promise.all([fetchOwners(token), fetchAllMeetings(token)]);
  // Enriquecimento é best-effort: sem contato/negócio a Agenda ainda funciona.
  try {
    await enrichMeetings(token, meetings);
  } catch {
    // segue sem os campos de contato/negócio
  }
  return { available: true as const, meetings, owners, fetchedAt: new Date().toISOString() };
}

export const maxDuration = 60; // busca paginada + enriquecimento pode levar dezenas de segundos

// Lista as reuniões do HubSpot (somente leitura) para a Agenda.
// Qualquer usuário logado pode ver (todos os acessos).
export async function GET(req: Request) {
  const { deny } = await requireUser();
  if (deny) return deny;

  const token = process.env.HUBSPOT_TOKEN;
  if (!token) {
    return NextResponse.json({ available: false, error: "HUBSPOT_TOKEN não configurado no servidor." });
  }

  try {
    // Uma busca ao HubSpot serve todo mundo por 2 minutos; "atualizar" só refaz se a última tem mais de 30 s.
    const fresh = new URL(req.url).searchParams.get("fresh") === "1";
    const atual = await cachedSWR("agenda:hubspot", 120000, 600000, () => buscarAgenda(token));
    const dados = fresh && Date.now() - Date.parse(atual.fetchedAt) > 30000 ? (invalidarCache("agenda:hubspot"), await cachedSWR("agenda:hubspot", 120000, 600000, () => buscarAgenda(token))) : atual;
    return NextResponse.json(dados, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ available: false, error: msg });
  }
}
