// Ferramentas do MCP só para administrador: leem a equipe toda (não mudam nada).
// Cada uma reaproveita a mesma função que alimenta a tela de gestão da V2.
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/permissions";
import { dadosPainel } from "@/lib/v2-painel";
import { dadosRanking } from "@/lib/v2-ldr";
import { dadosRelatorio } from "@/lib/v2-relatorios";
import { listarMetasV2, comProgresso } from "@/lib/v2-metas";
import { listarPrazos } from "@/lib/v2-prazos";
import { planilhasV2 } from "@/lib/v2-bases";
import { dadosTerritorios } from "@/lib/v2-territorios";
import { diagnostico } from "@/lib/v2-saude";
import { listarCasos } from "@/lib/v2-creditos";
import { consultarAuditoria, rotuloAcao } from "@/lib/auditoria-consulta";
import { CARGO_DESATIVADO } from "@/lib/auditoria-geral";

type Pessoa = { id: string; nome: string; role: string };
export type FerramentaEquipe = { name: string; title: string; description: string; inputSchema: Record<string, unknown>; rodar: (p: Pessoa) => Promise<unknown> };
const semEntrada = { type: "object", properties: {}, additionalProperties: false };
const DIA = 864e5;

// Confere o cargo na hora de usar (quem deixou de ser admin perde o acesso na hora).
const soAdmin = (f: (p: Pessoa) => Promise<unknown>) => async (p: Pessoa) => (isAdmin(p.role) ? f(p) : { erro: "Só o administrador pode ver os dados da equipe." });

export const FERRAMENTAS_EQUIPE: FerramentaEquipe[] = [
  {
    name: "equipe_visao_geral", title: "Visão geral da equipe", inputSchema: semEntrada,
    description: "Painel da equipe hoje: linhas feitas e meta do dia, projeção, cada pessoa (feito, meta, ritmo, última atividade), a área da vez, alertas que pedem decisão e prazos próximos.",
    rodar: soAdmin(async (p) => { const { mapa, ...resto } = await dadosPainel({ id: p.id, nome: p.nome }); void mapa; return resto; }),
  },
  {
    name: "equipe_ranking_do_dia", title: "Ranking do dia", inputSchema: semEntrada,
    description: "Ranking de hoje de todas as pessoas da equipe: linhas feitas e meta diária de cada uma.",
    rodar: soAdmin(async (p) => ({ ranking: (await dadosRanking(p.id)).ranking })),
  },
  {
    name: "equipe_relatorio", title: "Relatório da equipe", inputSchema: semEntrada,
    description: "Relatório de produção dos últimos 7 e 30 dias: total de linhas, qualidade, refeitas, tempo mediano por linha e, por pessoa, linhas, % da meta, qualidade, refeitas e tendência.",
    rodar: soAdmin(async () => {
      const ate = new Date();
      const [s7, s30] = await Promise.all([7, 30].map((d) => dadosRelatorio({ de: new Date(ate.getTime() - d * DIA), ate, orgao: null, pessoa: null })));
      const enxuto = ({ orgaos, pessoas, ...r }: Awaited<ReturnType<typeof dadosRelatorio>>) => { void orgaos; void pessoas; return r; };
      return { ultimos_7_dias: enxuto(s7), ultimos_30_dias: enxuto(s30) };
    }),
  },
  {
    name: "equipe_metas", title: "Metas da equipe", inputSchema: semEntrada,
    description: "Todas as metas criadas na V2 (individuais e de grupo): alvo, período, onde vale, quanto já foi feito e o progresso de cada pessoa.",
    rodar: soAdmin(async () => ({ metas: await comProgresso(await listarMetasV2()) })),
  },
  {
    name: "equipe_prazos", title: "Prazos da equipe", inputSchema: semEntrada,
    description: "Todos os prazos do LDR Hub (em aberto e concluídos), com responsável, data final (AAAA-MM-DD) e progresso.",
    rodar: soAdmin(async (p) => ({ prazos: await listarPrazos({ id: p.id, nome: p.nome }, true) })),
  },
  {
    name: "equipe_planilhas", title: "Planilhas e progresso", inputSchema: semEntrada,
    description: "Todas as planilhas (órgão e região) com linhas, linhas completas, % completo, última edição e quem está nelas agora.",
    rodar: soAdmin(async () => {
      const { planilhas } = await planilhasV2();
      return { planilhas: planilhas.map((x) => ({ planilha: `${x.orgao} · ${x.regiao}`, linhas: x.linhas, completas: x.completas, pct_completo: x.linhas ? Math.round((x.completas / x.linhas) * 100) : 0, editada_em: x.editadaEm, editando_agora: x.agora.map((a) => a.nome) })) };
    }),
  },
  {
    name: "equipe_territorios", title: "Territórios por pessoa", inputSchema: semEntrada,
    description: "Quais planilhas e estados cada LDR tem na carteira, quantas cidades e quanto já está completo.",
    rodar: soAdmin(async () => dadosTerritorios()),
  },
  {
    name: "equipe_saude_dos_dados", title: "Saúde dos dados", inputSchema: semEntrada,
    description: "Problemas de qualidade nas planilhas (cidades repetidas, traços, e-mail, telefone, site, nome e espaços), por planilha, e a % de linhas saudáveis.",
    rodar: soAdmin(async () => diagnostico()),
  },
  {
    name: "equipe_creditos_a_revisar", title: "Créditos a revisar", inputSchema: semEntrada,
    description: "Casos de crédito suspeitos (ritmo, hifens, grafia) com a pessoa, o dia, quantas linhas, o risco e a situação da decisão.",
    rodar: soAdmin(async () => ({ casos: (await listarCasos()).map(({ contactIds, ...c }) => { void contactIds; return c; }) })),
  },
  {
    name: "equipe_usuarios", title: "Usuários do sistema", inputSchema: semEntrada,
    description: "Pessoas com acesso ao LDR Hub: nome, e-mail, cargo e se estão ativas. Não mostra senhas nem chaves.",
    rodar: soAdmin(async () => ({ usuarios: (await prisma.user.findMany({ select: { name: true, email: true, role: true }, orderBy: { name: "asc" } })).map((u) => ({ nome: u.name || u.email, email: u.email, cargo: u.role === CARGO_DESATIVADO ? null : u.role, ativo: u.role !== CARGO_DESATIVADO })) })),
  },
  {
    name: "equipe_auditoria_recente", title: "Auditoria recente", inputSchema: semEntrada,
    description: "As últimas 50 ações registradas no sistema (quem fez, o quê e quando), sem endereço de rede nem dados técnicos.",
    rodar: soAdmin(async () => ({ acoes: (await consultarAuditoria({}, 50)).linhas.map((l) => ({ em: l.em.toISOString(), pessoa: l.atorNome, cargo: l.atorCargo, acao: rotuloAcao(l.acao), alvo: l.alvoNome, detalhes: l.detalhes })) })),
  },
];
