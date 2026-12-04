import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { requireUser } from "@/lib/guard";
import { lerPreferencias, pastaFotos } from "@/lib/v2-preferencias";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Serve a foto de uma pessoa para quem está logado (as fotos aparecem para a equipe toda).
export async function GET(_req: Request, { params }: { params: Promise<{ userId: string }> }) {
  const { deny } = await requireUser();
  if (deny) return deny;
  const { userId } = await params;
  const foto = (await lerPreferencias(userId)).foto;
  if (!foto || !/^[a-zA-Z0-9_-]+\.webp$/.test(foto)) return new Response("Sem foto", { status: 404 });
  try {
    const buf = await readFile(join(pastaFotos(), foto));
    return new Response(new Uint8Array(buf), { headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=300" } });
  } catch {
    return new Response("Sem foto", { status: 404 });
  }
}
