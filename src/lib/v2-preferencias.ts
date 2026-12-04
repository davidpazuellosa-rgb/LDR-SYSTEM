// Aparência por pessoa na V2: cor de destaque, tamanho do texto, densidade, cor das iniciais e a foto
// de perfil (com zoom e posição do recorte redondo). Tabela própria, criada sob demanda.
// O tema claro/escuro continua sendo a escolha do navegador (igual à V1).
import { prisma } from "@/lib/prisma";
import { cached, invalidarCache } from "@/lib/mini-cache";
import { PADRAO, type Preferencias } from "@/lib/v2-aparencia";
export { ACENTOS, CORES_INICIAIS, PADRAO, limpar, type Preferencias } from "@/lib/v2-aparencia";

let ensured = false;
export async function ensurePreferencias() {
  if (ensured) return;
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "UsuarioPreferencia" (
    "userId" TEXT PRIMARY KEY,
    "acento" TEXT NOT NULL DEFAULT 'sasi',
    "texto" TEXT NOT NULL DEFAULT 'm',
    "densidade" TEXT NOT NULL DEFAULT 'padrao',
    "corIniciais" TEXT,
    "foto" TEXT,
    "fotoZoom" INTEGER NOT NULL DEFAULT 120,
    "fotoX" INTEGER NOT NULL DEFAULT 50,
    "fotoY" INTEGER NOT NULL DEFAULT 50,
    "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  );`);
  ensured = true;
}

export async function lerPreferencias(userId: string): Promise<Preferencias> {
  if (!userId) return PADRAO;
  try {
    return await cached(`v2:pref:${userId}`, 15000, async () => {
      await ensurePreferencias();
      const r = await prisma.$queryRaw<Preferencias[]>`SELECT "acento","texto","densidade","corIniciais","foto","fotoZoom","fotoX","fotoY" FROM "UsuarioPreferencia" WHERE "userId" = ${userId}`;
      return r[0] ? { ...PADRAO, ...r[0] } : PADRAO;
    });
  } catch (e) {
    console.error("[v2] preferências falharam:", (e as Error).message);
    return PADRAO;
  }
}

export async function salvarPreferencias(userId: string, p: Partial<Preferencias> & { foto?: string | null }) {
  await ensurePreferencias();
  const atual = await lerPreferencias(userId);
  const n = { ...atual, ...p };
  await prisma.$executeRaw`INSERT INTO "UsuarioPreferencia" ("userId","acento","texto","densidade","corIniciais","foto","fotoZoom","fotoX","fotoY","atualizadoEm")
    VALUES (${userId}, ${n.acento}, ${n.texto}, ${n.densidade}, ${n.corIniciais}, ${n.foto}, ${n.fotoZoom}, ${n.fotoX}, ${n.fotoY}, now())
    ON CONFLICT ("userId") DO UPDATE SET "acento"=EXCLUDED."acento","texto"=EXCLUDED."texto","densidade"=EXCLUDED."densidade","corIniciais"=EXCLUDED."corIniciais",
      "foto"=EXCLUDED."foto","fotoZoom"=EXCLUDED."fotoZoom","fotoX"=EXCLUDED."fotoX","fotoY"=EXCLUDED."fotoY","atualizadoEm"=now()`;
  invalidarCache(`v2:pref:${userId}`);
  return n;
}

// Pasta das fotos: um volume da VPS da Amazônia em produção (FOTOS_DIR), copiado no backup.
export function pastaFotos(): string {
  return process.env.FOTOS_DIR || "/dados/fotos";
}
