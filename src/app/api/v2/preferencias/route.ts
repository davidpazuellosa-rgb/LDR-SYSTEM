import { NextResponse } from "next/server";
import { requireUser } from "@/lib/guard";
import { lerPreferencias, salvarPreferencias, limpar } from "@/lib/v2-preferencias";

export const dynamic = "force-dynamic";

// Aparência da própria pessoa (ninguém mexe na de outro).
export async function GET() {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  return NextResponse.json(await lerPreferencias(session?.user?.id || ""));
}

export async function PATCH(req: Request) {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  const id = session?.user?.id || "";
  const body = await req.json().catch(() => ({}));
  const p = limpar(body || {});
  const tirarFoto = body?.foto === null;
  const n = await salvarPreferencias(id, tirarFoto ? { ...p, foto: null } : p);
  return NextResponse.json(n);
}
