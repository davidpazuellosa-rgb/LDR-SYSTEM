import { NextResponse } from "next/server";
import { requireUser } from "@/lib/guard";
import { listarAvisos, marcarLidos } from "@/lib/v2-avisos";

export const dynamic = "force-dynamic";

// Avisos da própria pessoa (sino da V2).
export async function GET() {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  return NextResponse.json(await listarAvisos(session?.user?.id || ""));
}

// { ids: [...] } marca esses; { todos: true } marca todos.
export async function PATCH(req: Request) {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  const body = await req.json().catch(() => ({}));
  const ids = body?.todos === true ? "todos" : Array.isArray(body?.ids) ? body.ids.filter((x: unknown) => typeof x === "string") : [];
  await marcarLidos(session?.user?.id || "", ids);
  return NextResponse.json(await listarAvisos(session?.user?.id || ""));
}
