import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { currentRole } from "@/lib/current-role";
import { isAdmin, ROLE_LABELS } from "@/lib/permissions";
import PageHeader from "@/components/PageHeader";
import { relatorioDaPessoa } from "@/lib/auditoria-pessoa";
import { rotuloAcao } from "@/lib/auditoria-consulta";

export const dynamic = "force-dynamic";
const BASE = (process.env.NEXT_PUBLIC_BASE_PATH || "").trim().replace(/^\/+|\/+$/g, "");
const apiBase = BASE ? `/${BASE}` : "";
const fmt = (d: Date | null) => (d ? new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—");

export default async function AuditoriaPessoaPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!isAdmin(await currentRole(session))) redirect("/dashboard");
  const { id } = await params;
  const r = await relatorioDaPessoa(id);
  const linha = (k: string, v: string) => (<div className="flex justify-between gap-4 border-b border-slate-100 py-1.5 text-sm"><span className="text-slate-500">{k}</span><span className="text-right text-slate-800">{v}</span></div>);

  return (
    <>
      <PageHeader title={`Auditoria · ${r.nome}`} />
      <div className="space-y-6 p-8">
        <Link href="/configuracoes?aba=auditoria" className="text-sm text-indigo-600 hover:underline">← Voltar para Configurações → Auditoria</Link>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Ficha</h2>
            <a href={`${apiBase}/api/auditoria/pessoa/${id}/export`} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Baixar tudo que fez (CSV)</a>
          </div>
          {linha("Nome", r.nome)}
          {linha("E-mail", r.email ?? "—")}
          {linha("Situação", r.situacao)}
          {linha("Cargo", r.cargo ? (ROLE_LABELS[r.cargo] ?? r.cargo) : "—")}
          {linha("Conta criada em", fmt(r.criadaEm))}
          {linha("Último acesso", r.ultimoAcesso ? fmt(r.ultimoAcesso) : "ainda não registrado")}
          {linha("Acesso concedido por", r.concedidoPor ?? "não registrado")}
          {r.desativadoEm && linha("Desativada em", `${fmt(r.desativadoEm)} por ${r.desativadoPor ?? "—"}${r.motivo ? ` · motivo: ${r.motivo}` : ""}`)}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">O que fez</h2>
          {linha("Edições de célula", `${r.edicoes.total}${r.edicoes.total ? ` (de ${fmt(r.edicoes.primeira)} a ${fmt(r.edicoes.ultima)})` : ""}`)}
          {r.edicoes.porMes.map((m) => linha(`   ${m.mes}`, String(m.n)))}
          {linha("Eventos de planilha (importar, apagar, desfazer…)", String(r.eventosPlanilha))}
          {r.creditos.length === 0 ? linha("Créditos de preenchimento", "0") : r.creditos.map((c) => linha(`Créditos · ${c.acao}`, String(c.n)))}
          {linha("Registros da auditoria geral (feitos por ela ou sobre a conta)", String(r.auditoria.total))}
          {r.auditoria.porAcao.map((a) => linha(`   ${rotuloAcao(a.acao)}`, String(a.n)))}
        </section>

        {r.arquivosMensais.length > 0 && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Atenção: já existem arquivos mensais compactados. Edições e créditos de meses arquivados saíram do banco e não entram neste relatório nem no CSV;
            estão nos arquivos da página de auditoria.
          </p>
        )}
      </div>
    </>
  );
}
