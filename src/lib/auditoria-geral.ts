// AUDITORIA GERAL (ISO 27001 / 27701 / LGPD): trilha de TUDO que é feito de relevante no sistema —
// entradas, usuários e permissões, exportações, importações, exclusões e integrações.
//
//  - Tabela "AuditoriaGeral": SÓ INSERÇÃO. O sistema nunca faz UPDATE/DELETE aqui (a compactação
//    mensal move registros antigos para arquivo e deixa um marcador que preserva a cadeia).
//  - REGISTROS ENCADEADOS: cada linha guarda o hash da anterior. Alterar ou apagar uma linha
//    quebra a cadeia, e verificarCadeia() mostra onde.
//  - Tabela "UsuarioFicha": último acesso, quem concedeu o acesso, desativação (data, motivo e quem).
//    Nasce por CREATE IF NOT EXISTS, como as outras tabelas auxiliares (o banco de produção não migra por fora).
//
// Registrar NUNCA derruba a ação principal: se a auditoria falhar, o erro vai para o log do servidor.
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";

export type AcaoAuditoria =
  | "login.ok" | "login.falha" | "logout"
  | "senha.definida" | "senha.recuperada" | "senha.recuperacao_pedida"
  | "usuario.criado" | "usuario.nome" | "usuario.cargo" | "usuario.convite_reenviado"
  | "usuario.desativado" | "usuario.reativado" | "usuario.proprietario"
  | "usuario.v2_ligada" | "usuario.v2_desligada" | "metas.areas"
  | "prazo.criado" | "prazo.concluido" | "prazo.reaberto" | "prazo.apagado"
  | "meta.criada" | "meta.editada" | "meta.apagada"
  | "credito.caso" | "dados.correcao_massa" | "usuario.permissao"
  | "mcp.chave_criada" | "mcp.chave_revogada" | "mcp.uso"
  | "exportacao" | "importacao"
  | "exclusao.contato" | "exclusao.planilha" | "exclusao.orgao" | "exclusao.definitiva" | "restauracao"
  | "integracao.hubspot" | "integracao.aluno_a_bordo"
  | "usuario.removido_retroativo" | "convite.link_gerado"
  | "backup.gerado" | "sistema.auditoria_verificada" | "sistema.auditoria_compactada"
  | "auditoria.consulta" | "auditoria.exportacao";

export type EventoAuditoria = {
  acao: AcaoAuditoria;
  // Quem fez. Em login falho / recuperação de senha a pessoa pode não estar autenticada.
  atorId?: string | null;
  atorNome?: string | null;
  atorCargo?: string | null;
  alvoTipo?: string | null; // "usuario" | "planilha" | "contato" | "orgao" | ...
  alvoId?: string | null;
  alvoNome?: string | null;
  // Só o necessário (minimização de dados da LGPD): nunca senha, token ou conteúdo de contato.
  detalhes?: Record<string, unknown> | null;
  ip?: string | null;
  agente?: string | null;
};

export const HASH_GENESIS = "0".repeat(64);

let ensured = false;
export async function ensureAuditoriaGeral() {
  if (ensured) return;
  await prisma.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS "AuditoriaGeral" (
      "seq" BIGSERIAL PRIMARY KEY,
      "em" TIMESTAMP(3) NOT NULL,
      "acao" TEXT NOT NULL,
      "atorId" TEXT, "atorNome" TEXT, "atorCargo" TEXT,
      "alvoTipo" TEXT, "alvoId" TEXT, "alvoNome" TEXT,
      "detalhes" TEXT,
      "ip" TEXT, "agente" TEXT,
      "hashAnterior" TEXT NOT NULL,
      "hash" TEXT NOT NULL
    );`
  );
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "AuditoriaGeral_em_idx" ON "AuditoriaGeral" ("em");`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "AuditoriaGeral_acao_idx" ON "AuditoriaGeral" ("acao");`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "AuditoriaGeral_atorId_idx" ON "AuditoriaGeral" ("atorId");`);
  await prisma.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS "UsuarioFicha" (
      "userId" TEXT PRIMARY KEY,
      "ultimoAcesso" TIMESTAMP(3),
      "concedidoPorId" TEXT,
      "concedidoPorNome" TEXT,
      "concedidoEm" TIMESTAMP(3),
      "desativadoEm" TIMESTAMP(3),
      "desativadoPorId" TEXT,
      "desativadoPorNome" TEXT,
      "motivo" TEXT,
      "cargoAnterior" TEXT,
      "nome" TEXT,
      "email" TEXT
    );`
  );
  // Um arquivo por tabela e mês: o que saiu do banco na compactação, com a prova (hash final da
  // cadeia e SHA-256 do arquivo). A cadeia continua fechando: o 1º registro vivo aponta para o hashFinal daqui.
  await prisma.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS "AuditoriaArquivo" (
      "tabela" TEXT NOT NULL,
      "mes" TEXT NOT NULL,
      "arquivo" TEXT NOT NULL,
      "linhas" INTEGER NOT NULL,
      "primeiroSeq" BIGINT,
      "ultimoSeq" BIGINT,
      "hashInicial" TEXT,
      "hashFinal" TEXT,
      "sha256" TEXT NOT NULL,
      "em" TIMESTAMP(3) NOT NULL DEFAULT now(),
      "removidoEm" TIMESTAMP(3),
      PRIMARY KEY ("tabela","mes")
    );`
  );
  ensured = true;
}

// JSON com chaves em ordem fixa: o mesmo conteúdo SEMPRE gera o mesmo hash.
export function jsonEstavel(v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (Array.isArray(v)) return `[${v.map(jsonEstavel).join(",")}]`;
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${jsonEstavel(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}

export type LinhaChain = {
  em: Date | string; acao: string;
  atorId: string | null; atorNome: string | null; atorCargo: string | null;
  alvoTipo: string | null; alvoId: string | null; alvoNome: string | null;
  detalhes: string | null; ip: string | null; agente: string | null;
};

// Hash de uma linha = SHA-256 do hash anterior + o conteúdo (campos em ordem fixa).
export function calcularHash(anterior: string, l: LinhaChain): string {
  const em = l.em instanceof Date ? l.em.toISOString() : new Date(l.em).toISOString();
  const corpo = [em, l.acao, l.atorId, l.atorNome, l.atorCargo, l.alvoTipo, l.alvoId, l.alvoNome, l.detalhes, l.ip, l.agente]
    .map((x) => (x === null || x === undefined ? "" : String(x)))
    .join("␟"); // separador improvável em texto
  return createHash("sha256").update(`${anterior}␞${corpo}`).digest("hex");
}

const corta = (s: string | null | undefined, n: number) => (s ? String(s).slice(0, n) : null);

// IP e navegador de quem fez a requisição (quando há requisição). Nunca lança.
export function infoDaRequisicao(req?: Request | null): { ip: string | null; agente: string | null } {
  try {
    const h = req?.headers;
    if (!h) return { ip: null, agente: null };
    const ip = (h.get("x-forwarded-for") || "").split(",")[0].trim() || h.get("x-real-ip") || null;
    return { ip: corta(ip, 64), agente: corta(h.get("user-agent"), 200) };
  } catch {
    return { ip: null, agente: null };
  }
}

// Quem está logado, a partir da sessão do NextAuth (id/nome/cargo).
export function atorDaSessao(session: { user?: { id?: string | null; name?: string | null; email?: string | null; role?: string | null } | null } | null | undefined) {
  const u = session?.user;
  return { atorId: u?.id ?? null, atorNome: u?.name || u?.email || null, atorCargo: u?.role ?? null };
}

// Registra um evento na cadeia. Serializado por trava do Postgres para a cadeia nunca bifurcar,
// mesmo com várias pessoas agindo ao mesmo tempo. Nunca lança.
export async function registrarAuditoria(ev: EventoAuditoria, req?: Request | null): Promise<void> {
  try {
    await ensureAuditoriaGeral();
    const info = infoDaRequisicao(req);
    const linha: LinhaChain = {
      em: new Date(),
      acao: ev.acao,
      atorId: ev.atorId ?? null,
      atorNome: corta(ev.atorNome, 200),
      atorCargo: corta(ev.atorCargo, 40),
      alvoTipo: corta(ev.alvoTipo, 40),
      alvoId: corta(ev.alvoId, 100),
      alvoNome: corta(ev.alvoNome, 300),
      detalhes: ev.detalhes ? corta(jsonEstavel(ev.detalhes), 4000) : null,
      ip: ev.ip ?? info.ip,
      agente: ev.agente ?? info.agente,
    };
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(730100123)`;
      const ult = await tx.$queryRaw<{ hash: string }[]>`SELECT "hash" FROM "AuditoriaGeral" ORDER BY "seq" DESC LIMIT 1`;
      const anterior = ult[0]?.hash ?? HASH_GENESIS;
      const hash = calcularHash(anterior, linha);
      await tx.$executeRaw`INSERT INTO "AuditoriaGeral" ("em","acao","atorId","atorNome","atorCargo","alvoTipo","alvoId","alvoNome","detalhes","ip","agente","hashAnterior","hash")
        VALUES (${linha.em as Date}, ${linha.acao}, ${linha.atorId}, ${linha.atorNome}, ${linha.atorCargo}, ${linha.alvoTipo}, ${linha.alvoId}, ${linha.alvoNome}, ${linha.detalhes}, ${linha.ip}, ${linha.agente}, ${anterior}, ${hash})`;
    });
  } catch (e) {
    console.error("[auditoria] falhou ao registrar", ev.acao, (e as Error).message);
  }
}

export type ResultadoVerificacao = { ok: boolean; total: number; quebrouEmSeq: number | null; motivo: string | null; arquivosMensais?: number };

type LinhaComHash = LinhaChain & { seq: bigint | number; hashAnterior: string; hash: string };

// Confere uma sequência de linhas. `ancora` = hash que a 1ª linha deve apontar (null = aceita a 1ª).
// Pura (sem banco): é o que os testes e a verificação de arquivos mensais usam.
export function conferirLinhas(linhas: LinhaComHash[], ancora: string | null): { ok: boolean; quebrouEmSeq: number | null; motivo: string | null; ultimoHash: string | null } {
  let esperado = ancora;
  let ultimo: string | null = ancora;
  for (const l of linhas) {
    if (esperado !== null && l.hashAnterior !== esperado) {
      return { ok: false, quebrouEmSeq: Number(l.seq), motivo: "O registro anterior foi alterado ou removido (a cadeia não fecha).", ultimoHash: ultimo };
    }
    if (calcularHash(l.hashAnterior, l) !== l.hash) {
      return { ok: false, quebrouEmSeq: Number(l.seq), motivo: "O conteúdo deste registro foi alterado depois de gravado.", ultimoHash: ultimo };
    }
    esperado = l.hash;
    ultimo = l.hash;
  }
  return { ok: true, quebrouEmSeq: null, motivo: null, ultimoHash: ultimo };
}

// Percorre a cadeia inteira e confere cada hash. Mostra o PRIMEIRO ponto adulterado.
// Meses já compactados: confere que um mês começa onde o anterior terminou e que os registros
// que ficaram no banco continuam do último mês arquivado.
export async function verificarCadeia(): Promise<ResultadoVerificacao> {
  await ensureAuditoriaGeral();
  const arquivos = await prisma.$queryRaw<{ mes: string; primeiroSeq: bigint; hashInicial: string; hashFinal: string }[]>`
    SELECT "mes","primeiroSeq","hashInicial","hashFinal" FROM "AuditoriaArquivo" WHERE "tabela" = 'AuditoriaGeral' ORDER BY "mes" ASC`;
  for (let i = 1; i < arquivos.length; i++) {
    if (arquivos[i].hashInicial !== arquivos[i - 1].hashFinal) {
      return { ok: false, total: 0, quebrouEmSeq: Number(arquivos[i].primeiroSeq), motivo: `O arquivo de ${arquivos[i].mes} não continua de onde o de ${arquivos[i - 1].mes} terminou.`, arquivosMensais: arquivos.length };
    }
  }
  const ancora = arquivos.length ? arquivos[arquivos.length - 1].hashFinal : null;
  const linhas = await prisma.$queryRaw<LinhaComHash[]>`
    SELECT "seq","em","acao","atorId","atorNome","atorCargo","alvoTipo","alvoId","alvoNome","detalhes","ip","agente","hashAnterior","hash"
    FROM "AuditoriaGeral" ORDER BY "seq" ASC`;
  const r = conferirLinhas(linhas, ancora);
  return { ok: r.ok, total: linhas.length, quebrouEmSeq: r.quebrouEmSeq, motivo: r.motivo, arquivosMensais: arquivos.length };
}

// ---------- Ficha do usuário ----------

export async function marcarAcesso(userId: string, nome?: string | null, email?: string | null) {
  try {
    await ensureAuditoriaGeral();
    await prisma.$executeRaw`INSERT INTO "UsuarioFicha" ("userId","ultimoAcesso","nome","email") VALUES (${userId}, now(), ${nome ?? null}, ${email ?? null})
      ON CONFLICT ("userId") DO UPDATE SET "ultimoAcesso" = now(), "nome" = COALESCE(EXCLUDED."nome", "UsuarioFicha"."nome"), "email" = COALESCE(EXCLUDED."email", "UsuarioFicha"."email")`;
  } catch (e) {
    console.error("[auditoria] marcarAcesso falhou:", (e as Error).message);
  }
}

export async function registrarConcessao(userId: string, porId: string | null, porNome: string | null, nome?: string | null, email?: string | null) {
  try {
    await ensureAuditoriaGeral();
    await prisma.$executeRaw`INSERT INTO "UsuarioFicha" ("userId","concedidoPorId","concedidoPorNome","concedidoEm","nome","email") VALUES (${userId}, ${porId}, ${porNome}, now(), ${nome ?? null}, ${email ?? null})
      ON CONFLICT ("userId") DO UPDATE SET "concedidoPorId" = EXCLUDED."concedidoPorId", "concedidoPorNome" = EXCLUDED."concedidoPorNome", "concedidoEm" = now()`;
  } catch (e) {
    console.error("[auditoria] registrarConcessao falhou:", (e as Error).message);
  }
}

// Cargo que marca conta DESATIVADA. Fora de ROLES/OPERATOR_ROLES, então a pessoa some de listas
// de operação, ranking e metas e perde toda permissão sem mexer em cada consulta do sistema.
export const CARGO_DESATIVADO = "desativado";

export type FichaUsuario = {
  userId: string; ultimoAcesso: Date | null; concedidoPorNome: string | null; concedidoEm: Date | null;
  desativadoEm: Date | null; desativadoPorNome: string | null; motivo: string | null; cargoAnterior: string | null;
};
export async function fichasDeUsuarios(): Promise<Map<string, FichaUsuario>> {
  await ensureAuditoriaGeral();
  const rows = await prisma.$queryRaw<FichaUsuario[]>`SELECT "userId","ultimoAcesso","concedidoPorNome","concedidoEm","desativadoEm","desativadoPorNome","motivo","cargoAnterior" FROM "UsuarioFicha"`;
  return new Map(rows.map((r) => [r.userId, r]));
}

export async function desativarUsuario(userId: string, por: { id: string | null; nome: string | null }, motivo: string | null) {
  await ensureAuditoriaGeral();
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, name: true, email: true } });
  if (!u) return null;
  const cargoAnterior = u.role === CARGO_DESATIVADO ? null : u.role;
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`INSERT INTO "UsuarioFicha" ("userId","desativadoEm","desativadoPorId","desativadoPorNome","motivo","cargoAnterior","nome","email")
      VALUES (${userId}, now(), ${por.id}, ${por.nome}, ${motivo}, ${cargoAnterior}, ${u.name}, ${u.email})
      ON CONFLICT ("userId") DO UPDATE SET "desativadoEm" = now(), "desativadoPorId" = EXCLUDED."desativadoPorId", "desativadoPorNome" = EXCLUDED."desativadoPorNome", "motivo" = EXCLUDED."motivo",
        "cargoAnterior" = COALESCE(EXCLUDED."cargoAnterior", "UsuarioFicha"."cargoAnterior"), "nome" = EXCLUDED."nome", "email" = EXCLUDED."email"`;
    await tx.user.update({ where: { id: userId }, data: { role: CARGO_DESATIVADO } });
  });
  return { cargoAnterior: cargoAnterior ?? "ldr", nome: u.name, email: u.email };
}

export async function reativarUsuario(userId: string): Promise<{ cargo: string } | null> {
  await ensureAuditoriaGeral();
  const f = await prisma.$queryRaw<{ cargoAnterior: string | null }[]>`SELECT "cargoAnterior" FROM "UsuarioFicha" WHERE "userId" = ${userId}`;
  const cargo = f[0]?.cargoAnterior || "ldr";
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { role: cargo } });
    await tx.$executeRaw`UPDATE "UsuarioFicha" SET "desativadoEm" = NULL, "desativadoPorId" = NULL, "desativadoPorNome" = NULL, "motivo" = NULL WHERE "userId" = ${userId}`;
  });
  return { cargo };
}
