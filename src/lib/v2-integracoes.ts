// Integrações da empresa (V2, admin): situação de cada uma a partir do que já fica registrado na
// auditoria (cada sincronização grava se deu certo e o detalhe) e da configuração do servidor.
import { prisma } from "@/lib/prisma";
import { ensureAuditoriaGeral } from "@/lib/auditoria-geral";
import { isHubspotConfigured } from "@/lib/hubspot";

export type IdInteg = "hub" | "aab" | "mail";
export type Integracao = {
  id: IdInteg; nome: string; para: string; quando: string; configurada: boolean;
  situacao: "ok" | "erro" | "off"; ultima: string | null; detalhe: string; erros: { em: string; detalhe: string }[]; podeSincronizar: boolean;
};
type Ev = { em: Date; detalhes: string | null };
const ler = (d: string | null) => { try { return d ? JSON.parse(d) : {}; } catch { return {}; } };

async function eventos(acao: string, n = 30): Promise<Ev[]> {
  return prisma.$queryRaw<Ev[]>`SELECT "em","detalhes" FROM "AuditoriaGeral" WHERE "acao" = ${acao} ORDER BY "seq" DESC LIMIT ${n}`;
}
function montar(base: Omit<Integracao, "situacao" | "ultima" | "detalhe" | "erros">, evs: Ev[], resumir: (d: Record<string, unknown>) => string): Integracao {
  const d = evs.map((e) => ({ em: e.em.toISOString(), ...ler(e.detalhes) as { ok?: boolean; detalhe?: string } }));
  const ult = d[0];
  const erros = d.filter((x) => x.ok === false).slice(0, 5).map((x) => ({ em: x.em, detalhe: String(x.detalhe || "erro sem detalhe") }));
  return {
    ...base,
    situacao: !base.configurada ? "off" : ult && ult.ok === false ? "erro" : "ok",
    ultima: ult?.em ?? null,
    detalhe: !base.configurada ? "Não configurada no servidor" : ult ? (ult.ok === false ? String(ult.detalhe || "Falhou") : resumir(ult as Record<string, unknown>)) : "Ainda não rodou",
    erros,
  };
}

export async function integracoesDaEmpresa(): Promise<Integracao[]> {
  await ensureAuditoriaGeral();
  const hub = isHubspotConfigured();
  const [h, a, m] = await Promise.all([eventos("integracao.hubspot"), eventos("integracao.aluno_a_bordo"), eventos("convite.link_gerado", 10)]);
  const mailOk = !!process.env.RESEND_API_KEY;
  const ultMail = m.map((e) => ({ em: e.em.toISOString(), ...ler(e.detalhes) as { emailEnviado?: boolean } }))[0];
  return [
    montar({ id: "hub", nome: "HubSpot", para: "Traz e atualiza os contatos do Cidade na Mão no CRM", quando: "6h, 10h, 14h e 18h", configurada: hub, podeSincronizar: hub }, h, (d) => String(d.detalhe || "Sincronizado")),
    montar({ id: "aab", nome: "Aluno a Bordo", para: "Atualiza escolas e secretarias a partir do HubSpot", quando: "5h e 17h", configurada: hub, podeSincronizar: hub }, a, (d) => { const r = d.resumo as Record<string, number> | undefined; return r ? Object.entries(r).map(([k, v]) => `${v} ${k}`).join(" · ") : String(d.detalhe || "Sincronizado"); }),
    {
      id: "mail", nome: "E-mail de convites", para: "Envia convites e recuperação de senha", quando: "na hora", configurada: mailOk, podeSincronizar: false,
      situacao: !mailOk ? "off" : ultMail && ultMail.emailEnviado === false ? "erro" : "ok", ultima: ultMail?.em ?? null,
      detalhe: !mailOk ? "Não configurado no servidor" : `Remetente: ${process.env.EMAIL_FROM || "padrão"}${ultMail ? (ultMail.emailEnviado === false ? " · o último convite não saiu" : " · último convite enviado") : ""}`,
      erros: [],
    },
  ];
}
