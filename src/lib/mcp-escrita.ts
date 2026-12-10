// Ferramentas do MCP que ESCREVEM (só administrador, com a permissão "escrita" na chave).
// Regras: nada é gravado sem o código de confirmação (de uso único) que a prévia devolve; cada gravação vai para a auditoria com o aviso de que veio pela IA; só cria e conclui,
// nunca apaga.
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { isAdmin, OPERATOR_ROLES } from "@/lib/permissions";
import { registrarAuditoria } from "@/lib/auditoria-geral";
import { criarPrazo, prazoPorId, marcarPrazo, DATA_OK } from "@/lib/v2-prazos";
import { validarEntrada, salvarMetaV2 } from "@/lib/v2-metas";
import { planilhasV2 } from "@/lib/v2-bases";
import { avisar } from "@/lib/v2-avisos";

type Pessoa = { id: string; nome: string; role: string };
type Args = Record<string, unknown>;
export type FerramentaEscrita = { name: string; title: string; description: string; inputSchema: Record<string, unknown>; rodar: (p: Pessoa, a: Args) => Promise<unknown> };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const ator = (p: Pessoa) => ({ atorId: p.id, atorNome: p.nome, atorCargo: p.role });
const soAdmin = (f: (p: Pessoa, a: Args) => Promise<unknown>) => async (p: Pessoa, a: Args) => (isAdmin(p.role) ? f(p, a || {}) : { erro: "Só o administrador pode criar metas e prazos." });
const CONFIRMAR = { type: "string", description: "Código de confirmação que a PRÉVIA devolveu. Só envie depois que a pessoa aprovar a prévia, com os mesmos dados. Sem ele, nada é gravado." };

// Confirmação de uso único: a prévia devolve um código preso a quem pediu, a ferramenta e aos dados exatos;
// a gravação só acontece com esse código, uma vez, em até 10 minutos. Assim o que é gravado é exatamente o
// que foi mostrado na prévia (e uma gravação às cegas, num só passo, não existe).
const g = globalThis as unknown as { __ldrMcpConfirmar?: Map<string, { userId: string; marca: string; exp: number }> };
const pendentes = (g.__ldrMcpConfirmar ??= new Map());
const marcaDe = (ferramenta: string, a: Args) => {
  const { confirmar, ...dados } = a; void confirmar;
  const ordenado = JSON.stringify(dados, Object.keys(dados).sort());
  return createHash("sha256").update(ferramenta + "|" + ordenado).digest("hex");
};
function emitirCodigo(p: Pessoa, ferramenta: string, a: Args): string {
  const agora = Date.now();
  for (const [k, v] of pendentes) if (v.exp < agora) pendentes.delete(k);
  if (pendentes.size > 500) pendentes.clear();
  const codigo = randomBytes(12).toString("base64url");
  pendentes.set(codigo, { userId: p.id, marca: marcaDe(ferramenta, a), exp: agora + 10 * 60000 });
  return codigo;
}
// Confere e CONSOME o código. Devolve null se estiver certo, ou a mensagem de erro.
function consumirCodigo(p: Pessoa, ferramenta: string, a: Args): string | null {
  const c = typeof a.confirmar === "string" ? a.confirmar : "";
  const r = c ? pendentes.get(c) : undefined;
  if (!r || r.exp < Date.now() || r.userId !== p.id) return "Confirmação inválida ou vencida. Chame a ferramenta sem “confirmar” para ver a prévia e pegar um código novo.";
  if (r.marca !== marcaDe(ferramenta, a)) return "Os dados mudaram depois da prévia. Peça uma prévia nova com os dados finais.";
  pendentes.delete(c);
  return null;
}
const PROXIMO = "Mostre a prévia à pessoa. Só se ela aprovar, chame de novo com os MESMOS dados e confirmar=<codigo_de_confirmacao>.";

async function pessoaPorNome(txt: string): Promise<{ ok: true; id: string; nome: string } | { ok: false; erro: string }> {
  const ops = await prisma.user.findMany({ where: { role: { in: OPERATOR_ROLES } }, select: { id: true, name: true, email: true } });
  const q = norm(txt);
  const achadas = ops.filter((o) => o.id === txt || norm(o.name || o.email) === q);
  const parecidas = achadas.length ? achadas : ops.filter((o) => norm(o.name || o.email).includes(q));
  if (parecidas.length === 1) return { ok: true, id: parecidas[0].id, nome: parecidas[0].name || parecidas[0].email };
  return { ok: false, erro: parecidas.length ? `Mais de uma pessoa parece com “${txt}”: ${parecidas.map((o) => o.name || o.email).join(", ")}. Use o nome completo.` : `Não achei “${txt}” entre os LDRs e pré-vendedores. Use equipe_usuarios para ver os nomes.` };
}
async function planilhaPorNome(txt: string): Promise<{ ok: true; id: string; nome: string } | { ok: false; erro: string }> {
  const { planilhas } = await planilhasV2();
  const q = norm(txt);
  const achadas = planilhas.filter((x) => x.id === txt || norm(`${x.orgao} · ${x.regiao}`) === q);
  const parecidas = achadas.length ? achadas : planilhas.filter((x) => norm(`${x.orgao} ${x.regiao}`).includes(q));
  if (parecidas.length === 1) return { ok: true, id: parecidas[0].id, nome: `${parecidas[0].orgao} · ${parecidas[0].regiao}` };
  return { ok: false, erro: parecidas.length ? `Mais de uma planilha parece com “${txt}”: ${parecidas.map((x) => `${x.orgao} · ${x.regiao}`).join("; ")}.` : `Não achei a planilha “${txt}”. Use equipe_planilhas para ver os nomes.` };
}
const dmy = (ate: string) => ate.split("-").reverse().join("/");

export const FERRAMENTAS_ESCRITA: FerramentaEscrita[] = [
  {
    name: "criar_prazo", title: "Criar prazo",
    description: "Cria um prazo no LDR Hub (para uma pessoa ou para a equipe toda). Chame primeiro sem “confirmar” para receber a prévia e um código; só grava com esse código, depois que a pessoa aprovar. A pessoa responsável é avisada.",
    inputSchema: { type: "object", additionalProperties: false, required: ["titulo", "ate"], properties: { titulo: { type: "string", description: "Nome do prazo, até 120 letras." }, ate: { type: "string", description: "Data final, AAAA-MM-DD." }, responsavel: { type: "string", description: "Nome do LDR ou pré-vendedor responsável. Sem isso, o prazo é da equipe toda." }, planilha: { type: "string", description: "Planilha ligada ao prazo, como “Câmara · Nordeste” (opcional)." }, confirmar: CONFIRMAR } },
    rodar: soAdmin(async (p, a) => {
      const titulo = String(a.titulo || "").trim().slice(0, 120), ate = String(a.ate || "");
      if (!titulo || !DATA_OK.test(ate)) return { erro: "Informe o título e a data final no formato AAAA-MM-DD." };
      let resp: { id: string; nome: string } | null = null, base: { id: string; nome: string } | null = null;
      if (a.responsavel) { const r = await pessoaPorNome(String(a.responsavel)); if (!r.ok) return { erro: r.erro }; resp = r; }
      if (a.planilha) { const r = await planilhaPorNome(String(a.planilha)); if (!r.ok) return { erro: r.erro }; base = r; }
      const resumo = { prazo: titulo, ate, para: resp ? resp.nome : "a equipe toda", planilha: base?.nome ?? null };
      if (!a.confirmar) return { gravado: false, previa: resumo, codigo_de_confirmacao: emitirCodigo(p, "criar_prazo", a), proximo_passo: PROXIMO };
      const negado = consumirCodigo(p, "criar_prazo", a); if (negado) return { erro: negado };
      const id = await criarPrazo({ titulo, ate, responsavelId: resp?.id ?? null, baseId: base?.id ?? null, porId: p.id });
      await registrarAuditoria({ ...ator(p), acao: "prazo.criado", alvoTipo: "prazo", alvoId: id, alvoNome: titulo, detalhes: { ate, responsavelId: resp?.id ?? null, baseId: base?.id ?? null, via: "mcp" } });
      if (resp) await avisar(resp.id, { tipo: "prazo", titulo: "Novo prazo para você", detalhe: `${titulo} · até ${dmy(ate)}`, link: "/v2/prazos" });
      return { gravado: true, id, ...resumo };
    }),
  },
  {
    name: "concluir_prazo", title: "Concluir ou reabrir prazo",
    description: "Marca um prazo como concluído (ou reabre). Use equipe_prazos para achar o id. Chame primeiro sem “confirmar” (prévia e código) e só grave com o código, depois da aprovação da pessoa.",
    inputSchema: { type: "object", additionalProperties: false, required: ["id"], properties: { id: { type: "string", description: "Id do prazo (de equipe_prazos)." }, feito: { type: "boolean", description: "true conclui (padrão), false reabre." }, confirmar: CONFIRMAR } },
    rodar: soAdmin(async (p, a) => {
      const pz = await prazoPorId(String(a.id || ""));
      if (!pz) return { erro: "Prazo não encontrado. Use equipe_prazos para ver os ids." };
      const feito = a.feito !== false;
      if (!a.confirmar) return { gravado: false, previa: { prazo: pz.titulo, ate: pz.ate, vai_ficar: feito ? "concluído" : "em aberto" }, codigo_de_confirmacao: emitirCodigo(p, "concluir_prazo", a), proximo_passo: PROXIMO };
      const negado = consumirCodigo(p, "concluir_prazo", a); if (negado) return { erro: negado };
      await marcarPrazo(pz.id, feito);
      await registrarAuditoria({ ...ator(p), acao: feito ? "prazo.concluido" : "prazo.reaberto", alvoTipo: "prazo", alvoId: pz.id, alvoNome: pz.titulo, detalhes: { via: "mcp" } });
      return { gravado: true, prazo: pz.titulo, situacao: feito ? "concluído" : "em aberto" };
    }),
  },
  {
    name: "criar_meta", title: "Criar meta",
    description: "Cria uma meta no LDR Hub. “conta” diz o que conta: linhas (preenchidas), correcoes ou validacoes. “periodo”: dia, semana, mes ou data (com “ate”). “para”: todos (cada pessoa recebe a meta), grupo (a equipe soma) ou marcadas (só as pessoas listadas). As pessoas afetadas são avisadas. Chame primeiro sem “confirmar” (prévia e código) e só grave com o código, depois da aprovação da pessoa.",
    inputSchema: { type: "object", additionalProperties: false, required: ["nome", "conta", "qtd", "periodo", "para"], properties: {
      nome: { type: "string", description: "Nome da meta, até 80 letras." }, conta: { type: "string", enum: ["linhas", "correcoes", "validacoes"] }, qtd: { type: "integer", minimum: 1, maximum: 100000 },
      periodo: { type: "string", enum: ["dia", "semana", "mes", "data"] }, ate: { type: "string", description: "Data final AAAA-MM-DD (só quando periodo = data)." },
      para: { type: "string", enum: ["todos", "grupo", "marcadas"] }, pessoas: { type: "array", items: { type: "string" }, description: "Nomes, só quando para = marcadas." },
      planilha: { type: "string", description: "Limita a uma planilha, como “Câmara · Nordeste” (opcional)." }, estado: { type: "string", description: "Limita a um estado, sigla como BA (opcional, só para linhas e validações)." }, campanha: { type: "string", description: "Campanha (só para correções, opcional)." }, confirmar: CONFIRMAR } },
    rodar: soAdmin(async (p, a) => {
      let baseId: string | null = null, planilhaNome: string | null = null;
      if (a.planilha) { const r = await planilhaPorNome(String(a.planilha)); if (!r.ok) return { erro: r.erro }; baseId = r.id; planilhaNome = r.nome; }
      const ids: string[] = [], nomes: string[] = [];
      if (a.para === "marcadas") for (const n of Array.isArray(a.pessoas) ? a.pessoas : []) { const r = await pessoaPorNome(String(n)); if (!r.ok) return { erro: r.erro }; ids.push(r.id); nomes.push(r.nome); }
      const v = validarEntrada({ ...a, baseId, pessoas: ids });
      if (!v.ok) return { erro: v.erro };
      const resumo = { meta: v.e.nome, conta: v.e.conta, quantidade: v.e.qtd, periodo: v.e.periodo === "data" ? `até ${v.e.ate}` : v.e.periodo, para: v.e.para === "marcadas" ? nomes : v.e.para === "grupo" ? "a equipe soma junta" : "cada pessoa da equipe", planilha: planilhaNome, estado: v.e.estado, campanha: v.e.campanha };
      if (!a.confirmar) return { gravado: false, previa: resumo, codigo_de_confirmacao: emitirCodigo(p, "criar_meta", a), proximo_passo: PROXIMO };
      const negado = consumirCodigo(p, "criar_meta", a); if (negado) return { erro: negado };
      const r = await salvarMetaV2(v.e, p.id);
      await registrarAuditoria({ ...ator(p), acao: "meta.criada", alvoTipo: "meta", alvoId: r.id, alvoNome: v.e.nome, detalhes: { conta: v.e.conta, qtd: v.e.qtd, periodo: v.e.periodo, ate: v.e.ate, para: v.e.para, pessoas: v.e.pessoas.length, baseId: v.e.baseId, estado: v.e.estado, via: "mcp" } });
      await Promise.all(r.afetados.map((id) => avisar(id, { tipo: "meta", titulo: "Nova meta para você", detalhe: v.e.nome, link: "/v2/minhas-metas" })));
      return { gravado: true, id: r.id, ...resumo, pessoas_avisadas: r.afetados.length };
    }),
  },
];
