// Backup diário das planilhas no Google Drive compartilhado (Comercial › LDR).
// Um Excel por execução, com uma aba por planilha (mesmas colunas e rótulos da exportação) e uma aba
// "Índice". Fica numa pasta "Backup AAAA-MM-DD" dentro da pasta configurada; pastas com mais de
// DIAS_GUARDA dias vão para a lixeira do Drive. Cada execução fica na tabela BackupDrive e na auditoria.
//
// Configuração (no .env.production do VPS da Amazônia):
//   GOOGLE_SA_JSON_B64      = JSON da conta de serviço do Google, em base64
//   DRIVE_BACKUP_FOLDER_ID  = id da pasta de destino (a conta de serviço precisa ser membro do Drive compartilhado)
import { createSign, randomBytes } from "node:crypto";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { resolveBaseColumns } from "@/lib/base-columns";
import { ensureContactCustomTable } from "@/lib/custom-columns";
import { ensureContactOrdemColuna } from "@/lib/contact-ordem";
import { tabelaDaBase, type ExportRow } from "@/lib/base-export";

export const DIAS_GUARDA = 30;
const DRIVE = "https://www.googleapis.com/drive/v3";
type SA = { client_email: string; private_key: string };

export function configDrive(): { sa: SA; pasta: string } | null {
  const bruto = process.env.GOOGLE_SA_JSON_B64 ? Buffer.from(process.env.GOOGLE_SA_JSON_B64, "base64").toString("utf8") : process.env.GOOGLE_SA_JSON || "";
  const pasta = process.env.DRIVE_BACKUP_FOLDER_ID || "";
  if (!bruto || !pasta) return null;
  try {
    const sa = JSON.parse(bruto) as SA;
    return sa.client_email && sa.private_key ? { sa, pasta } : null;
  } catch { return null; }
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
// JWT assinado (RS256) trocado por um token de acesso do Google.
export function assertivaJwt(sa: SA, agora = Math.floor(Date.now() / 1000)): string {
  const cab = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const corpo = b64url(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/drive", aud: "https://oauth2.googleapis.com/token", iat: agora, exp: agora + 3600 }));
  const ass = createSign("RSA-SHA256").update(`${cab}.${corpo}`).sign(sa.private_key);
  return `${cab}.${corpo}.${b64url(ass)}`;
}
async function token(sa: SA): Promise<string> {
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: assertivaJwt(sa) }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new Error(`Login no Google recusado: ${d.error_description || d.error || r.status}`);
  return d.access_token;
}
async function drive<T>(tk: string, caminho: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(caminho.startsWith("http") ? caminho : DRIVE + caminho, { ...init, headers: { Authorization: `Bearer ${tk}`, ...(init.headers || {}) } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Drive respondeu ${r.status}: ${d?.error?.message || "erro"}`);
  return d as T;
}
const COMUM = "supportsAllDrives=true&includeItemsFromAllDrives=true";
async function pastaDoDia(tk: string, pai: string, nome: string): Promise<string> {
  const q = encodeURIComponent(`'${pai}' in parents and name = '${nome}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`);
  const achou = await drive<{ files: { id: string }[] }>(tk, `/files?q=${q}&${COMUM}&fields=files(id)`);
  if (achou.files[0]) return achou.files[0].id;
  return (await drive<{ id: string }>(tk, `/files?supportsAllDrives=true&fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: nome, mimeType: "application/vnd.google-apps.folder", parents: [pai] }) })).id;
}
async function subir(tk: string, pai: string, nome: string, dados: Buffer): Promise<{ id: string; webViewLink?: string }> {
  const fronteira = "ldr" + randomBytes(8).toString("hex");
  const meta = JSON.stringify({ name: nome, parents: [pai] });
  const corpo = Buffer.concat([
    Buffer.from(`--${fronteira}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${fronteira}\r\nContent-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet\r\n\r\n`),
    dados, Buffer.from(`\r\n--${fronteira}--`),
  ]);
  return drive(tk, "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,webViewLink", { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${fronteira}` }, body: corpo });
}
async function limparAntigas(tk: string, pai: string): Promise<number> {
  const corte = new Date(Date.now() - DIAS_GUARDA * 864e5).toISOString();
  const q = encodeURIComponent(`'${pai}' in parents and mimeType = 'application/vnd.google-apps.folder' and name contains 'Backup ' and createdTime < '${corte}' and trashed = false`);
  const velhas = await drive<{ files: { id: string }[] }>(tk, `/files?q=${q}&${COMUM}&fields=files(id)&pageSize=100`);
  for (const f of velhas.files) await drive(tk, `/files/${f.id}?supportsAllDrives=true`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }) });
  return velhas.files.length;
}

// Nome de aba válido no Excel: até 31 letras, sem []:*?/\ e sem repetir.
export function nomeDeAba(nome: string, usados: Set<string>): string {
  const base = nome.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Planilha";
  let n = base, i = 2;
  while (usados.has(n.toLowerCase())) { const suf = ` (${i++})`; n = base.slice(0, 31 - suf.length) + suf; }
  usados.add(n.toLowerCase());
  return n;
}

// Excel com todas as planilhas (uma aba cada) e o índice.
export async function montarExcel(): Promise<{ dados: Buffer; planilhas: number; linhas: number }> {
  await Promise.all([ensureContactCustomTable(), ensureContactOrdemColuna()]);
  const bases = await prisma.base.findMany({ select: { id: true, name: true, headers: true }, orderBy: { name: "asc" } });
  const wb = XLSX.utils.book_new(), usados = new Set<string>(["índice"]);
  const indice: (string | number)[][] = [["Planilha", "Aba", "Linhas"]];
  let total = 0;
  for (const b of bases) {
    const rows = await prisma.contact.findMany({ where: { baseId: b.id, deletedAt: null }, orderBy: [{ ordem: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] });
    const cols = resolveBaseColumns(b.headers as Record<string, unknown> | null);
    const custom: Record<string, Record<string, string>> = {};
    if (cols.some((c) => c.kind === "custom") && rows.length) for (const v of await prisma.contactCustomValue.findMany({ where: { contactId: { in: rows.map((r) => r.id) } }, select: { contactId: true, colKey: true, valor: true } })) (custom[v.contactId] ||= {})[v.colKey] = v.valor ?? "";
    const aba = nomeDeAba(b.name, usados);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(tabelaDaBase({ cols, rows: rows as unknown as ExportRow[], customValues: custom })), aba);
    indice.push([b.name, aba, rows.length]);
    total += rows.length;
  }
  indice.push([], ["Gerado em", new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }), ""]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(indice), "Índice");
  wb.SheetNames = ["Índice", ...wb.SheetNames.filter((n) => n !== "Índice")];
  return { dados: XLSX.write(wb, { type: "buffer", bookType: "xlsx", compression: true }) as Buffer, planilhas: bases.length, linhas: total };
}

let ensuring: Promise<void> | null = null;
const ensureBackups = () => (ensuring ??= prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "BackupDrive" ("id" TEXT PRIMARY KEY, "em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "origem" TEXT NOT NULL, "ok" BOOLEAN NOT NULL, "arquivo" TEXT, "bytes" INTEGER, "planilhas" INTEGER, "linhas" INTEGER, "link" TEXT, "erro" TEXT, "porId" TEXT);`).then(() => undefined).catch((e) => { ensuring = null; throw e; }));

export type Execucao = { id: string; em: string; origem: string; ok: boolean; arquivo: string | null; bytes: number | null; planilhas: number | null; linhas: number | null; link: string | null; erro: string | null };
export async function ultimasExecucoes(n = 10): Promise<Execucao[]> {
  await ensureBackups();
  const r = await prisma.$queryRaw<(Omit<Execucao, "em"> & { em: Date })[]>`SELECT "id","em","origem","ok","arquivo","bytes","planilhas","linhas","link","erro" FROM "BackupDrive" ORDER BY "em" DESC LIMIT ${n}`;
  return r.map((x) => ({ ...x, em: x.em.toISOString() }));
}

let rodando = false;
export async function fazerBackup(origem: "agendado" | "manual", porId: string | null): Promise<Execucao> {
  await ensureBackups();
  const id = "bk_" + randomBytes(9).toString("base64url");
  const registrar = async (e: Partial<Execucao> & { ok: boolean }) => {
    await prisma.$executeRaw`INSERT INTO "BackupDrive" ("id","origem","ok","arquivo","bytes","planilhas","linhas","link","erro","porId") VALUES (${id}, ${origem}, ${e.ok}, ${e.arquivo ?? null}, ${e.bytes ?? null}, ${e.planilhas ?? null}, ${e.linhas ?? null}, ${e.link ?? null}, ${e.erro ?? null}, ${porId})`;
    return (await ultimasExecucoes(1))[0];
  };
  const cfg = configDrive();
  if (!cfg) return registrar({ ok: false, erro: "Backup no Drive ainda não configurado (falta a conta de serviço do Google ou a pasta)." });
  if (rodando) return registrar({ ok: false, erro: "Já existe um backup rodando agora." });
  rodando = true;
  try {
    const { dados, planilhas, linhas } = await montarExcel();
    const tk = await token(cfg.sa);
    const agora = new Date(), dia = agora.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    const hora = agora.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).replace(":", "h");
    const arquivo = `LDR Hub - planilhas - ${dia} ${hora}.xlsx`;
    const pasta = await pastaDoDia(tk, cfg.pasta, `Backup ${dia}`);
    const up = await subir(tk, pasta, arquivo, dados);
    await limparAntigas(tk, cfg.pasta).catch(() => 0);
    return registrar({ ok: true, arquivo, bytes: dados.length, planilhas, linhas, link: up.webViewLink ?? null });
  } catch (e) {
    return registrar({ ok: false, erro: (e as Error).message.slice(0, 300) });
  } finally {
    rodando = false;
  }
}
