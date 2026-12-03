// COMPACTAÇÃO E RETENÇÃO DA AUDITORIA (fase 2).
//
//  - 90 dias ficam consultáveis na tela (no banco). Meses INTEIROS mais antigos viram um arquivo
//    comprimido por mês (.jsonl.gz) numa pasta fora do banco, e saem do banco só depois de o
//    arquivo ser relido e conferido (contagem, SHA-256 e, na trilha encadeada, a cadeia inteira).
//  - Trilha encadeada (AuditoriaGeral): a tabela "AuditoriaArquivo" guarda o hash final de cada mês;
//    o primeiro registro que fica no banco aponta para ele, então a cadeia continua fechando.
//  - CelulaLog e CreditoLog (histórico de edições e créditos) entram na mesma rotina.
//  - Retenção: 5 anos. Arquivo mais velho é apagado; a linha de controle (com o hash) fica.
//  - O sistema só apaga do banco o que acabou de gravar e conferir no arquivo.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { ensureAuditoriaGeral, conferirLinhas, verificarCadeia, type LinhaChain, type ResultadoVerificacao } from "@/lib/auditoria-geral";

export const DIAS_CONSULTAVEIS = 90;
export const ANOS_RETENCAO = 5;

export function pastaArquivo(): string {
  return process.env.AUDITORIA_ARQUIVO_DIR || "/arquivo-auditoria";
}

export type TabelaArquivada = "AuditoriaGeral" | "CelulaLog" | "CreditoLog";
export const TABELAS: TabelaArquivada[] = ["AuditoriaGeral", "CelulaLog", "CreditoLog"];
const PREFIXO: Record<TabelaArquivada, string> = { AuditoriaGeral: "auditoriageral", CelulaLog: "celulalog", CreditoLog: "creditolog" };

export function nomeDoArquivo(tabela: TabelaArquivada, mes: string): string {
  return `${PREFIXO[tabela]}-${mes}.jsonl.gz`;
}

// Primeiro dia (UTC) do mês que contém "agora - 90 dias". Tudo ANTES disso são meses inteiros fora da janela.
export function limiteDeCompactacao(agora: Date = new Date()): Date {
  const d = new Date(agora.getTime() - DIAS_CONSULTAVEIS * 86400000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

export function mesDe(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
function inicioDoMes(mes: string): Date {
  const [y, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1));
}
function fimDoMes(mes: string): Date {
  const [y, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1));
}

const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

function gravarArquivo(nome: string, texto: string): { caminho: string; sha: string } {
  const dir = pastaArquivo();
  fs.mkdirSync(dir, { recursive: true });
  const gz = zlib.gzipSync(Buffer.from(texto, "utf8"), { level: 9 });
  const caminho = path.join(dir, nome);
  const tmp = `${caminho}.tmp`;
  fs.writeFileSync(tmp, gz);
  fs.renameSync(tmp, caminho);
  return { caminho, sha: sha256(gz) };
}

function lerLinhas(caminho: string): { sha: string; linhas: string[] } {
  const gz = fs.readFileSync(caminho);
  const texto = zlib.gunzipSync(gz).toString("utf8");
  return { sha: sha256(gz), linhas: texto.split("\n").filter((x) => x.length > 0) };
}

type LinhaGeral = LinhaChain & { seq: bigint; hashAnterior: string; hash: string };
const jsonLinhaGeral = (l: LinhaGeral) =>
  JSON.stringify({ ...l, seq: String(l.seq), em: (l.em instanceof Date ? l.em : new Date(l.em)).toISOString() });
function reviverGeral(s: string): LinhaGeral {
  const o = JSON.parse(s);
  return { ...o, seq: BigInt(o.seq), em: new Date(o.em) };
}

export type ResumoCompactacao = {
  arquivosCriados: string[];
  linhasMovidas: number;
  arquivosApagadosPorRetencao: string[];
  erros: string[];
};

async function compactarAuditoriaGeral(limite: Date, r: ResumoCompactacao) {
  const topo = await prisma.$queryRaw<{ s: bigint | null }[]>`SELECT max("seq") AS s FROM "AuditoriaGeral" WHERE "em" < ${limite}`;
  const ate = topo[0]?.s;
  if (ate === null || ate === undefined) return;
  const linhas = await prisma.$queryRaw<LinhaGeral[]>`
    SELECT "seq","em","acao","atorId","atorNome","atorCargo","alvoTipo","alvoId","alvoNome","detalhes","ip","agente","hashAnterior","hash"
    FROM "AuditoriaGeral" WHERE "seq" <= ${ate} ORDER BY "seq" ASC`;
  const porMes = new Map<string, LinhaGeral[]>();
  for (const l of linhas) {
    const m = mesDe(l.em instanceof Date ? l.em : new Date(l.em));
    if (!porMes.has(m)) porMes.set(m, []);
    porMes.get(m)!.push(l);
  }
  const meses = [...porMes.keys()].sort();
  for (const mes of meses) {
    try {
      const ja = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "AuditoriaArquivo" WHERE "tabela" = 'AuditoriaGeral' AND "mes" = ${mes}`;
      if (ja[0]?.n) { r.erros.push(`AuditoriaGeral ${mes}: já existe arquivo deste mês; nada foi apagado`); continue; }
      const doMes = porMes.get(mes)!;
      const anterior = await prisma.$queryRaw<{ hashFinal: string }[]>`SELECT "hashFinal" FROM "AuditoriaArquivo" WHERE "tabela" = 'AuditoriaGeral' ORDER BY "mes" DESC LIMIT 1`;
      const ancora = anterior[0]?.hashFinal ?? null;
      // 1) a cadeia do mês precisa fechar ANTES de arquivar (não arquiva dado já adulterado sem avisar)
      const pre = conferirLinhas(doMes, ancora);
      if (!pre.ok) { r.erros.push(`AuditoriaGeral ${mes}: cadeia não fecha (registro ${pre.quebrouEmSeq}); nada foi apagado`); continue; }
      // 2) grava, relê e confere o arquivo
      const nome = nomeDoArquivo("AuditoriaGeral", mes);
      const g = gravarArquivo(nome, doMes.map(jsonLinhaGeral).join("\n") + "\n");
      const rel = lerLinhas(g.caminho);
      const reLidas = rel.linhas.map(reviverGeral);
      const pos = conferirLinhas(reLidas, ancora);
      if (rel.sha !== g.sha || reLidas.length !== doMes.length || !pos.ok || pos.ultimoHash !== doMes[doMes.length - 1].hash) {
        fs.rmSync(g.caminho, { force: true });
        r.erros.push(`AuditoriaGeral ${mes}: o arquivo gravado não bateu com o banco; nada foi apagado`);
        continue;
      }
      // 3) só agora tira do banco, junto com o registro de controle
      const primeiro = doMes[0];
      const ultimo = doMes[doMes.length - 1];
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(730100123)`;
        await tx.$executeRaw`INSERT INTO "AuditoriaArquivo" ("tabela","mes","arquivo","linhas","primeiroSeq","ultimoSeq","hashInicial","hashFinal","sha256")
          VALUES ('AuditoriaGeral', ${mes}, ${nome}, ${doMes.length}, ${primeiro.seq}, ${ultimo.seq}, ${primeiro.hashAnterior}, ${ultimo.hash}, ${g.sha})`;
        const apagadas = await tx.$executeRaw`DELETE FROM "AuditoriaGeral" WHERE "seq" >= ${primeiro.seq} AND "seq" <= ${ultimo.seq}`;
        if (apagadas !== doMes.length) throw new Error(`apagou ${apagadas} de ${doMes.length}`);
      });
      r.arquivosCriados.push(nome);
      r.linhasMovidas += doMes.length;
    } catch (e) {
      r.erros.push(`AuditoriaGeral ${mes}: ${(e as Error).message}`);
    }
  }
}

async function compactarTabelaSimples(tabela: "CelulaLog" | "CreditoLog", limite: Date, r: ResumoCompactacao) {
  let meses: { mes: string }[];
  try {
    meses = await prisma.$queryRawUnsafe<{ mes: string }[]>(
      `SELECT DISTINCT to_char(date_trunc('month',"em"),'YYYY-MM') AS mes FROM "${tabela}" WHERE "em" < $1 ORDER BY 1`, limite
    );
  } catch { return; } // tabela ainda não existe
  for (const { mes } of meses) {
    try {
      const ja = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "AuditoriaArquivo" WHERE "tabela" = ${tabela} AND "mes" = ${mes}`;
      if (ja[0]?.n) { r.erros.push(`${tabela} ${mes}: já existe arquivo deste mês; nada foi apagado`); continue; }
      const ini = inicioDoMes(mes), fim = fimDoMes(mes);
      const rows = await prisma.$queryRawUnsafe<{ j: unknown }[]>(
        `SELECT to_jsonb(t) AS j FROM "${tabela}" t WHERE "em" >= $1 AND "em" < $2 ORDER BY "em", "id"`, ini, fim
      );
      if (rows.length === 0) continue;
      const nome = nomeDoArquivo(tabela, mes);
      const g = gravarArquivo(nome, rows.map((x) => JSON.stringify(x.j)).join("\n") + "\n");
      const rel = lerLinhas(g.caminho);
      if (rel.sha !== g.sha || rel.linhas.length !== rows.length) {
        fs.rmSync(g.caminho, { force: true });
        r.erros.push(`${tabela} ${mes}: o arquivo gravado não bateu com o banco; nada foi apagado`);
        continue;
      }
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`INSERT INTO "AuditoriaArquivo" ("tabela","mes","arquivo","linhas","sha256") VALUES (${tabela}, ${mes}, ${nome}, ${rows.length}, ${g.sha})`;
        const apagadas = await tx.$executeRawUnsafe(`DELETE FROM "${tabela}" WHERE "em" >= $1 AND "em" < $2`, ini, fim);
        if (apagadas !== rows.length) throw new Error(`apagou ${apagadas} de ${rows.length}`);
      });
      r.arquivosCriados.push(nome);
      r.linhasMovidas += rows.length;
    } catch (e) {
      r.erros.push(`${tabela} ${mes}: ${(e as Error).message}`);
    }
  }
}

async function aplicarRetencao(agora: Date, r: ResumoCompactacao) {
  const corte = mesDe(new Date(Date.UTC(agora.getUTCFullYear() - ANOS_RETENCAO, agora.getUTCMonth(), 1)));
  const velhos = await prisma.$queryRaw<{ tabela: string; mes: string; arquivo: string }[]>`
    SELECT "tabela","mes","arquivo" FROM "AuditoriaArquivo" WHERE "mes" < ${corte} AND "removidoEm" IS NULL`;
  for (const v of velhos) {
    try {
      fs.rmSync(path.join(pastaArquivo(), v.arquivo), { force: true });
      await prisma.$executeRaw`UPDATE "AuditoriaArquivo" SET "removidoEm" = now() WHERE "tabela" = ${v.tabela} AND "mes" = ${v.mes}`;
      r.arquivosApagadosPorRetencao.push(v.arquivo);
    } catch (e) {
      r.erros.push(`retenção ${v.arquivo}: ${(e as Error).message}`);
    }
  }
}

// Rotina diária. Nunca lança: devolve o resumo (com os erros) para o log e para a trilha.
export async function compactarAuditoria(agora: Date = new Date()): Promise<ResumoCompactacao> {
  const r: ResumoCompactacao = { arquivosCriados: [], linhasMovidas: 0, arquivosApagadosPorRetencao: [], erros: [] };
  try {
    await ensureAuditoriaGeral();
    const limite = limiteDeCompactacao(agora);
    await compactarAuditoriaGeral(limite, r);
    await compactarTabelaSimples("CelulaLog", limite, r);
    await compactarTabelaSimples("CreditoLog", limite, r);
    await aplicarRetencao(agora, r);
  } catch (e) {
    r.erros.push((e as Error).message);
  }
  return r;
}

export type ArquivoMensal = { tabela: string; mes: string; arquivo: string; linhas: number; hashFinal: string | null; sha256: string; em: Date; removidoEm: Date | null };
export async function listarArquivos(): Promise<ArquivoMensal[]> {
  await ensureAuditoriaGeral();
  return prisma.$queryRaw<ArquivoMensal[]>`SELECT "tabela","mes","arquivo","linhas","hashFinal","sha256","em","removidoEm" FROM "AuditoriaArquivo" ORDER BY "mes" DESC, "tabela" ASC`;
}

// Só aceita nome que está na tabela de controle (nunca um caminho vindo do navegador).
export async function caminhoDoArquivo(nome: string): Promise<string | null> {
  if (!/^[a-z]+-\d{4}-\d{2}\.jsonl\.gz$/.test(nome)) return null;
  const ok = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "AuditoriaArquivo" WHERE "arquivo" = ${nome} AND "removidoEm" IS NULL`;
  if (!ok[0]?.n) return null;
  const p = path.join(pastaArquivo(), nome);
  return fs.existsSync(p) ? p : null;
}

export type VerificacaoCompleta = {
  cadeia: ResultadoVerificacao;
  arquivos: { verificados: number; problemas: string[] };
  ok: boolean;
};

// Confere a cadeia do banco E os arquivos mensais no disco (existência, SHA-256, cadeia interna).
export async function verificacaoCompleta(): Promise<VerificacaoCompleta> {
  const cadeia = await verificarCadeia();
  const problemas: string[] = [];
  let verificados = 0;
  for (const a of await listarArquivos()) {
    if (a.removidoEm) continue;
    const p = path.join(pastaArquivo(), a.arquivo);
    if (!fs.existsSync(p)) { problemas.push(`${a.arquivo}: arquivo não está na pasta`); continue; }
    try {
      const { sha, linhas } = lerLinhas(p);
      if (sha !== a.sha256) { problemas.push(`${a.arquivo}: o arquivo foi alterado (SHA-256 diferente do registrado)`); continue; }
      if (linhas.length !== a.linhas) { problemas.push(`${a.arquivo}: número de linhas diferente do registrado`); continue; }
      if (a.tabela === "AuditoriaGeral") {
        const ini = await prisma.$queryRaw<{ hashInicial: string }[]>`SELECT "hashInicial" FROM "AuditoriaArquivo" WHERE "tabela" = 'AuditoriaGeral' AND "mes" = ${a.mes}`;
        const c = conferirLinhas(linhas.map(reviverGeral), ini[0]?.hashInicial ?? null);
        if (!c.ok || c.ultimoHash !== a.hashFinal) { problemas.push(`${a.arquivo}: a cadeia dentro do arquivo não fecha`); continue; }
      }
      verificados++;
    } catch (e) {
      problemas.push(`${a.arquivo}: ${(e as Error).message}`);
    }
  }
  return { cadeia, arquivos: { verificados, problemas }, ok: cadeia.ok && problemas.length === 0 };
}
