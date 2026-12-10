// Saúde dos dados (V2, admin): problemas encontrados nas planilhas, por tipo e planilha, com
// gravidade e um exemplo. "Resolver em massa" só existe onde a correção é segura (padronizar nome,
// tirar espaços sobrando); fica registrada (CelulaLog e tabela CorrecaoMassa) e pode ser desfeita.
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { registrarCelulas } from "@/lib/auditoria";
import { tipoOrgao, regiaoDoNomeDaBase } from "@/lib/completude";
import { soTracos, valorConta, ehNaoPossui } from "@/lib/valor-conta";
import { ufSiglaEstrita } from "@/lib/uf";
import { cachedSWR, invalidarCache } from "@/lib/mini-cache";

export type TipoProblema = "duplicadas" | "tracos" | "email" | "telefone" | "site" | "nome" | "espacos";
export const PROBLEMA: Record<TipoProblema, { titulo: string; g: 1 | 2 | 3; massa: boolean }> = {
  duplicadas: { titulo: "Cidades duplicadas", g: 3, massa: false },
  tracos: { titulo: "Células só com traço", g: 3, massa: false },
  email: { titulo: "E-mails inválidos", g: 2, massa: false },
  telefone: { titulo: "Telefone sem DDD", g: 2, massa: false },
  site: { titulo: "Site com endereço inválido", g: 2, massa: false },
  nome: { titulo: "Nome fora do padrão", g: 1, massa: true },
  espacos: { titulo: "Espaços sobrando", g: 1, massa: true },
};
const CAMPOS_TEXTO = ["cidade", "telefonePrefeitura", "emailInstitucional", "nomePrefeito", "whatsapp", "siteOficial", "secretariaAdmin"];
const PARTICULAS = new Set(["da", "de", "do", "das", "dos", "e"]);

// "joão  DA silva" → "João da Silva"
export function padronizarNome(v: string): string {
  return v.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR").split(" ").map((p, i) => (i > 0 && PARTICULAS.has(p) ? p : p.charAt(0).toLocaleUpperCase("pt-BR") + p.slice(1))).join(" ");
}
const conta = (v: string | null) => valorConta(v) && !ehNaoPossui(v);
export function problemasDaLinha(l: Record<string, string | null>): { tipo: TipoProblema; campo: string; valor: string; correcao?: string }[] {
  const out: { tipo: TipoProblema; campo: string; valor: string; correcao?: string }[] = [];
  for (const k of CAMPOS_TEXTO) { const v = l[k]; if (v && soTracos(v)) out.push({ tipo: "tracos", campo: k, valor: v }); }
  const em = l.emailInstitucional;
  if (conta(em) && !/^\S+@\S+\.\S+$/.test(em!.trim())) out.push({ tipo: "email", campo: "emailInstitucional", valor: em! });
  for (const k of ["telefonePrefeitura", "whatsapp"]) { const v = l[k]; if (conta(v) && ![10, 11].includes(v!.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "").length)) out.push({ tipo: "telefone", campo: k, valor: v! }); }
  const s = l.siteOficial;
  if (conta(s) && !/^(https?:\/\/)?(www\.)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(s!.trim())) out.push({ tipo: "site", campo: "siteOficial", valor: s! });
  const n = l.nomePrefeito;
  if (conta(n) && /\p{L}/u.test(n!) && padronizarNome(n!) !== n!.trim().replace(/\s+/g, " ") && (n === n!.toLocaleLowerCase("pt-BR") || n === n!.toLocaleUpperCase("pt-BR"))) out.push({ tipo: "nome", campo: "nomePrefeito", valor: n!, correcao: padronizarNome(n!) });
  for (const k of CAMPOS_TEXTO) { const v = l[k]; if (v && !soTracos(v) && v !== v.trim().replace(/\s{2,}/g, " ")) out.push({ tipo: "espacos", campo: k, valor: v, correcao: v.trim().replace(/\s{2,}/g, " ") }); }
  return out;
}

export type Problema = { id: string; tipo: TipoProblema; titulo: string; baseId: string; planilha: string; n: number; g: 1 | 2 | 3; exemplo: string; massa: boolean };
export function diagnostico() {
  return cachedSWR("v2:saude", 120000, 900000, async () => {
    const [linhas, bases] = await Promise.all([
      prisma.contact.findMany({ where: { deletedAt: null, cidade: { not: null } }, select: Object.fromEntries(["id", "baseId", "estado", ...CAMPOS_TEXTO].map((k) => [k, true])) as Record<string, true> }) as unknown as Promise<Record<string, string | null>[]>,
      prisma.base.findMany({ select: { id: true, name: true } }),
    ]);
    const nome = new Map(bases.map((b) => [b.id, `${tipoOrgao(b.name)} · ${regiaoDoNomeDaBase(b.name) || b.name}`]));
    const grupo = new Map<string, Problema>();
    const somar = (tipo: TipoProblema, baseId: string, exemplo: string) => {
      const id = `${tipo}|${baseId}`, p = grupo.get(id) || { id, tipo, titulo: PROBLEMA[tipo].titulo, baseId, planilha: nome.get(baseId) || "Planilha", n: 0, g: PROBLEMA[tipo].g, exemplo, massa: PROBLEMA[tipo].massa };
      p.n++; grupo.set(id, p);
    };
    const comProblema = new Set<string>();
    const vistas = new Map<string, number>();
    for (const l of linhas) {
      if (!valorConta(l.cidade)) continue;
      const k = `${l.baseId}|${(l.cidade || "").trim().toLowerCase()}|${ufSiglaEstrita(l.estado) || ""}`;
      vistas.set(k, (vistas.get(k) || 0) + 1);
      if (vistas.get(k) === 2) { somar("duplicadas", l.baseId!, `${l.cidade} aparece mais de uma vez`); comProblema.add(l.id!); }
      for (const p of problemasDaLinha(l)) { somar(p.tipo, l.baseId!, `${l.cidade} · “${p.valor.length > 40 ? p.valor.slice(0, 40) + "…" : p.valor}”`); comProblema.add(l.id!); }
    }
    const total = linhas.filter((l) => valorConta(l.cidade)).length;
    return { problemas: [...grupo.values()], total, saudaveis: total ? Math.round(((total - comProblema.size) / total) * 100) : 100 };
  });
}

// Correção em massa (só nome e espaços), registrada para poder desfazer.
let ensuring: Promise<void> | null = null;
const ensureMassa = () => (ensuring ??= prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "CorrecaoMassa" ("id" TEXT PRIMARY KEY, "tipo" TEXT NOT NULL, "baseId" TEXT NOT NULL, "itens" TEXT NOT NULL, "porId" TEXT, "em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "desfeitaEm" TIMESTAMP(3));`).then(() => undefined).catch((e) => { ensuring = null; throw e; }));

type Item = { contactId: string; campo: string; de: string; para: string };
export async function previa(tipo: TipoProblema, baseId: string): Promise<Item[]> {
  if (!PROBLEMA[tipo]?.massa) return [];
  const linhas = await prisma.contact.findMany({ where: { baseId, deletedAt: null }, select: Object.fromEntries(["id", ...CAMPOS_TEXTO].map((k) => [k, true])) as Record<string, true> }) as unknown as Record<string, string | null>[];
  return linhas.flatMap((l) => problemasDaLinha(l).filter((p) => p.tipo === tipo && p.correcao !== undefined).map((p) => ({ contactId: l.id!, campo: p.campo, de: p.valor, para: p.correcao! })));
}
async function aplicar(baseId: string, itens: Item[], porId: string) {
  for (const it of itens) {
    await prisma.contact.update({ where: { id: it.contactId }, data: { [it.campo]: it.para } });
    await registrarCelulas(baseId, it.contactId, porId, [{ campo: it.campo, de: it.de, para: it.para }]);
  }
  invalidarCache("v2:saude"); invalidarCache("v2:bases");
}
export async function resolverEmMassa(tipo: TipoProblema, baseId: string, porId: string): Promise<{ id: string; n: number }> {
  await ensureMassa();
  const itens = await previa(tipo, baseId);
  if (!itens.length) return { id: "", n: 0 };
  await aplicar(baseId, itens, porId);
  const id = "cm_" + randomBytes(9).toString("base64url");
  await prisma.$executeRaw`INSERT INTO "CorrecaoMassa" ("id","tipo","baseId","itens","porId") VALUES (${id}, ${tipo}, ${baseId}, ${JSON.stringify(itens)}, ${porId})`;
  return { id, n: itens.length };
}
// Desfaz a última correção em massa daquele tipo e planilha (só células que ainda estão como ficaram).
export async function desfazerMassa(tipo: TipoProblema, baseId: string, porId: string): Promise<number> {
  await ensureMassa();
  const r = (await prisma.$queryRaw<{ id: string; itens: string }[]>`SELECT "id","itens" FROM "CorrecaoMassa" WHERE "tipo" = ${tipo} AND "baseId" = ${baseId} AND "desfeitaEm" IS NULL ORDER BY "em" DESC LIMIT 1`)[0];
  if (!r) return 0;
  const itens = JSON.parse(r.itens) as Item[];
  const atuais = new Map((await prisma.contact.findMany({ where: { id: { in: itens.map((i) => i.contactId) } }, select: Object.fromEntries(["id", ...CAMPOS_TEXTO].map((k) => [k, true])) as Record<string, true> }) as unknown as Record<string, string | null>[]).map((c) => [c.id!, c]));
  const voltar = itens.filter((i) => atuais.get(i.contactId)?.[i.campo] === i.para).map((i) => ({ ...i, de: i.para, para: i.de }));
  await aplicar(baseId, voltar, porId);
  await prisma.$executeRaw`UPDATE "CorrecaoMassa" SET "desfeitaEm" = NOW() WHERE "id" = ${r.id}`;
  return voltar.length;
}
export async function corrigidasRecentes(): Promise<{ tipo: TipoProblema; baseId: string; n: number }[]> {
  await ensureMassa();
  const r = await prisma.$queryRaw<{ tipo: string; baseId: string; itens: string }[]>`SELECT DISTINCT ON ("tipo","baseId") "tipo","baseId","itens" FROM "CorrecaoMassa" WHERE "desfeitaEm" IS NULL AND "em" >= NOW() - INTERVAL '7 days' ORDER BY "tipo","baseId","em" DESC`;
  return r.map((x) => ({ tipo: x.tipo as TipoProblema, baseId: x.baseId, n: (JSON.parse(x.itens) as Item[]).length }));
}
