// Ferramentas do MCP que ESCREVEM (só administrador, com a permissão "escrita" na chave).
// Regras: nada é gravado sem "confirmar": true (sem ele a IA recebe só a prévia e deve perguntar à
// pessoa); cada gravação vai para a auditoria com o aviso de que veio pela IA; só cria e conclui,
// nunca apaga.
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
const CONFIRMAR = { type: "boolean", description: "Só envie true depois que a pessoa disser que pode gravar. Sem isso, nada é gravado e você recebe só a prévia." };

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
    description: "Cria um prazo no LDR Hub (para uma pessoa ou para a equipe toda). Peça à pessoa para confirmar antes de enviar confirmar=true; a pessoa responsável é avisada.",
    inputSchema: { type: "object", additionalProperties: false, required: ["titulo", "ate"], properties: { titulo: { type: "string", description: "Nome do prazo, até 120 letras." }, ate: { type: "string", description: "Data final, AAAA-MM-DD." }, responsavel: { type: "string", description: "Nome do LDR ou pré-vendedor responsável. Sem isso, o prazo é da equipe toda." }, planilha: { type: "string", description: "Planilha ligada ao prazo, como “Câmara · Nordeste” (opcional)." }, confirmar: CONFIRMAR } },
    rodar: soAdmin(async (p, a) => {
      const titulo = String(a.titulo || "").trim().slice(0, 120), ate = String(a.ate || "");
      if (!titulo || !DATA_OK.test(ate)) return { erro: "Informe o título e a data final no formato AAAA-MM-DD." };
      let resp: { id: string; nome: string } | null = null, base: { id: string; nome: string } | null = null;
      if (a.responsavel) { const r = await pessoaPorNome(String(a.responsavel)); if (!r.ok) return { erro: r.erro }; resp = r; }
      if (a.planilha) { const r = await planilhaPorNome(String(a.planilha)); if (!r.ok) return { erro: r.erro }; base = r; }
      const resumo = { prazo: titulo, ate, para: resp ? resp.nome : "a equipe toda", planilha: base?.nome ?? null };
      if (a.confirmar !== true) return { gravado: false, previa: resumo, proximo_passo: "Mostre a prévia à pessoa e, se ela aprovar, chame de novo com confirmar=true." };
      const id = await criarPrazo({ titulo, ate, responsavelId: resp?.id ?? null, baseId: base?.id ?? null, porId: p.id });
      await registrarAuditoria({ ...ator(p), acao: "prazo.criado", alvoTipo: "prazo", alvoId: id, alvoNome: titulo, detalhes: { ate, responsavelId: resp?.id ?? null, baseId: base?.id ?? null, via: "mcp" } });
      if (resp) await avisar(resp.id, { tipo: "prazo", titulo: "Novo prazo para você", detalhe: `${titulo} · até ${dmy(ate)}`, link: "/v2/prazos" });
      return { gravado: true, id, ...resumo };
    }),
  },
  {
    name: "concluir_prazo", title: "Concluir ou reabrir prazo",
    description: "Marca um prazo como concluído (ou reabre). Use equipe_prazos para achar o id. Peça confirmação à pessoa antes de enviar confirmar=true.",
    inputSchema: { type: "object", additionalProperties: false, required: ["id"], properties: { id: { type: "string", description: "Id do prazo (de equipe_prazos)." }, feito: { type: "boolean", description: "true conclui (padrão), false reabre." }, confirmar: CONFIRMAR } },
    rodar: soAdmin(async (p, a) => {
      const pz = await prazoPorId(String(a.id || ""));
      if (!pz) return { erro: "Prazo não encontrado. Use equipe_prazos para ver os ids." };
      const feito = a.feito !== false;
      if (a.confirmar !== true) return { gravado: false, previa: { prazo: pz.titulo, ate: pz.ate, vai_ficar: feito ? "concluído" : "em aberto" }, proximo_passo: "Mostre à pessoa e, se ela aprovar, chame de novo com confirmar=true." };
      await marcarPrazo(pz.id, feito);
      await registrarAuditoria({ ...ator(p), acao: feito ? "prazo.concluido" : "prazo.reaberto", alvoTipo: "prazo", alvoId: pz.id, alvoNome: pz.titulo, detalhes: { via: "mcp" } });
      return { gravado: true, prazo: pz.titulo, situacao: feito ? "concluído" : "em aberto" };
    }),
  },
  {
    name: "criar_meta", title: "Criar meta",
    description: "Cria uma meta no LDR Hub. “conta” diz o que conta: linhas (preenchidas), correcoes ou validacoes. “periodo”: dia, semana, mes ou data (com “ate”). “para”: todos (cada pessoa recebe a meta), grupo (a equipe soma) ou marcadas (só as pessoas listadas). As pessoas afetadas são avisadas. Peça confirmação antes de enviar confirmar=true.",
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
      if (a.confirmar !== true) return { gravado: false, previa: resumo, proximo_passo: "Mostre a prévia à pessoa e, se ela aprovar, chame de novo com confirmar=true." };
      const r = await salvarMetaV2(v.e, p.id);
      await registrarAuditoria({ ...ator(p), acao: "meta.criada", alvoTipo: "meta", alvoId: r.id, alvoNome: v.e.nome, detalhes: { conta: v.e.conta, qtd: v.e.qtd, periodo: v.e.periodo, ate: v.e.ate, para: v.e.para, pessoas: v.e.pessoas.length, baseId: v.e.baseId, estado: v.e.estado, via: "mcp" } });
      await Promise.all(r.afetados.map((id) => avisar(id, { tipo: "meta", titulo: "Nova meta para você", detalhe: v.e.nome, link: "/v2/minhas-metas" })));
      return { gravado: true, id: r.id, ...resumo, pessoas_avisadas: r.afetados.length };
    }),
  },
];
