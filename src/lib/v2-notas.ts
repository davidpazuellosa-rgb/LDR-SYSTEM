// Notas por linha da planilha (V2), com menção a pessoas (@Nome). Cada menção vira aviso no sino.
// Tabela própria, criada sob demanda. Só inserção: nota não é editada; quem escreveu pode apagar.
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";

export type Nota = { id: string; contactId: string; autorId: string; autorNome: string; texto: string; mencoes: string[]; criadoEm: Date };

let ensured = false;
export async function ensureNotas() {
  if (ensured) return;
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "Nota" (
    "id" TEXT PRIMARY KEY,
    "baseId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "autorId" TEXT NOT NULL,
    "autorNome" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "mencoes" TEXT[] NOT NULL DEFAULT '{}',
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "apagadaEm" TIMESTAMP(3)
  );`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "Nota_contactId_idx" ON "Nota" ("contactId");`);
  ensured = true;
}

export const MAX_NOTA = 1000;

// Menções válidas: só ids de pessoas que aparecem escritas no texto como @Nome (evita aviso "fantasma").
export function mencoesNoTexto(texto: string, candidatos: { id: string; nome: string }[]): string[] {
  const t = texto.toLowerCase();
  return [...new Set(candidatos.filter((c) => c.nome && t.includes("@" + c.nome.toLowerCase())).map((c) => c.id))];
}

export async function notasDaLinha(contactId: string): Promise<Nota[]> {
  await ensureNotas();
  return prisma.$queryRaw<Nota[]>`SELECT "id","contactId","autorId","autorNome","texto","mencoes","criadoEm" FROM "Nota" WHERE "contactId" = ${contactId} AND "apagadaEm" IS NULL ORDER BY "criadoEm" ASC LIMIT 200`;
}

export async function criarNota(n: { baseId: string; contactId: string; autorId: string; autorNome: string; texto: string; mencoes: string[] }) {
  await ensureNotas();
  const id = "nt_" + randomBytes(9).toString("base64url");
  await prisma.$executeRaw`INSERT INTO "Nota" ("id","baseId","contactId","autorId","autorNome","texto","mencoes") VALUES (${id}, ${n.baseId}, ${n.contactId}, ${n.autorId}, ${n.autorNome}, ${n.texto}, ${n.mencoes})`;
  return id;
}

// Apaga (marca) só a nota da própria pessoa.
export async function apagarNota(id: string, autorId: string): Promise<boolean> {
  await ensureNotas();
  const n = await prisma.$executeRaw`UPDATE "Nota" SET "apagadaEm" = now() WHERE "id" = ${id} AND "autorId" = ${autorId} AND "apagadaEm" IS NULL`;
  return n > 0;
}
