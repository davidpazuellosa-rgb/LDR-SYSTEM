import { NextResponse } from "next/server";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { requireUser } from "@/lib/guard";
import { lerPreferencias, salvarPreferencias, pastaFotos } from "@/lib/v2-preferencias";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BYTES = 5 * 1024 * 1024;

// Foto de perfil da própria pessoa: chega uma imagem (até 5 MB), sai um WEBP de até 512 px,
// sem metadados (localização da câmera etc.). O nome do arquivo é aleatório; a foto antiga é apagada.
export async function POST(req: Request) {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  const id = session?.user?.id || "";
  const form = await req.formData().catch(() => null);
  const arq = form?.get("foto");
  if (!(arq instanceof File)) return NextResponse.json({ error: "Escolha uma imagem." }, { status: 400 });
  if (!/^image\/(jpeg|png|webp|gif|heic|heif)$/.test(arq.type)) return NextResponse.json({ error: "Use JPG, PNG ou WEBP." }, { status: 400 });
  if (arq.size > MAX_BYTES) return NextResponse.json({ error: "Imagem grande demais: até 5 MB." }, { status: 400 });

  let saida: Buffer;
  try {
    saida = await sharp(Buffer.from(await arq.arrayBuffer())).rotate().resize(512, 512, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch {
    return NextResponse.json({ error: "Não foi possível ler essa imagem." }, { status: 400 });
  }
  const pasta = pastaFotos();
  const nome = `${id.replace(/[^a-zA-Z0-9_-]/g, "")}-${randomBytes(6).toString("hex")}.webp`;
  try {
    await mkdir(pasta, { recursive: true });
    await writeFile(join(pasta, nome), saida);
  } catch (e) {
    console.error("[v2] foto: não foi possível gravar em", pasta, (e as Error).message);
    return NextResponse.json({ error: "Não foi possível guardar a foto agora. Tente de novo mais tarde." }, { status: 500 });
  }

  const antiga = (await lerPreferencias(id)).foto;
  const n = await salvarPreferencias(id, { foto: nome, fotoZoom: 120, fotoX: 50, fotoY: 50 });
  if (antiga && antiga !== nome) await unlink(join(pasta, antiga)).catch(() => {});
  return NextResponse.json(n);
}

export async function DELETE() {
  const { session, deny } = await requireUser();
  if (deny) return deny;
  const id = session?.user?.id || "";
  const antiga = (await lerPreferencias(id)).foto;
  const n = await salvarPreferencias(id, { foto: null });
  if (antiga) await unlink(join(pastaFotos(), antiga)).catch(() => {});
  return NextResponse.json(n);
}
