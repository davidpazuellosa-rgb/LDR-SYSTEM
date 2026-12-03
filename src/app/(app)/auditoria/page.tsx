import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { currentRole } from "@/lib/current-role";
import { isAdmin } from "@/lib/permissions";
import PageHeader from "@/components/PageHeader";
import VerificarIntegridade from "@/components/VerificarIntegridade";
import { acoesExistentes, consultarAuditoria, lerFiltro, rotuloAcao } from "@/lib/auditoria-consulta";
import { listarPessoas } from "@/lib/auditoria-pessoa";
import { listarArquivos, DIAS_CONSULTAVEIS, ANOS_RETENCAO } from "@/lib/auditoria-arquivo";
import { registrarAuditoria, atorDaSessao } from "@/lib/auditoria-geral";

export const dynamic = "force-dynamic";
const POR_PAGINA = 50;
const BASE = (process.env.NEXT_PUBLIC_BASE_PATH || "").trim().replace(/^\/+|\/+$/g, "");
const apiBase = BASE ? `/${BASE}` : "";
const fmt = (d: Date | string | null) => (d ? new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "medium" }) : "—");

export default async function AuditoriaPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await auth();
  if (!isAdmin(await currentRole(session))) redirect("/dashboard");
  const sp = await searchParams;
  const filtro = lerFiltro(sp);
  const pagina = Math.max(1, Number(Array.isArray(sp.p) ? sp.p[0] : sp.p) || 1);
  const [{ linhas, total }, acoes, pessoas, arquivos] = await Promise.all([
    consultarAuditoria(filtro, POR_PAGINA, (pagina - 1) * POR_PAGINA), acoesExistentes(), listarPessoas(), listarArquivos(),
  ]);
  if (pagina === 1 && !filtro.pessoa && !filtro.acao && !filtro.de && !filtro.ate) {
    await registrarAuditoria({ ...atorDaSessao(session), acao: "auditoria.consulta", alvoTipo: "auditoria" });
  }
  const qs = (extra: Record<string, string>) => new URLSearchParams({ ...Object.fromEntries(Object.entries(filtro).filter(([, v]) => v) as [string, string][]), ...extra }).toString();
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const campo = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700";

  return (
    <>
      <PageHeader title="Auditoria" />
      <div className="space-y-6 p-8">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Integridade</h2>
          <p className="mb-3 mt-1 text-sm text-slate-500">
            Cada registro leva o hash do anterior. Se alguém alterar ou apagar algo, a conferência mostra em qual registro a cadeia deixou de fechar.
            O sistema também confere sozinho todos os dias.
          </p>
          <VerificarIntegridade apiBase={apiBase} />
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Registros (últimos {DIAS_CONSULTAVEIS} dias)</h2>
          <form method="get" className="my-3 flex flex-wrap items-end gap-3">
            <label className="text-xs text-slate-500">Pessoa<br />
              <select name="pessoa" defaultValue={filtro.pessoa ?? ""} className={campo}>
                <option value="">Todas</option>
                {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}{p.situacao !== "ativa" ? ` (${p.situacao})` : ""}</option>)}
              </select>
            </label>
            <label className="text-xs text-slate-500">Ação<br />
              <select name="acao" defaultValue={filtro.acao ?? ""} className={campo}>
                <option value="">Todas</option>
                {acoes.map((a) => <option key={a} value={a}>{rotuloAcao(a)}</option>)}
              </select>
            </label>
            <label className="text-xs text-slate-500">De<br /><input type="date" name="de" defaultValue={filtro.de ?? ""} className={campo} /></label>
            <label className="text-xs text-slate-500">Até<br /><input type="date" name="ate" defaultValue={filtro.ate ?? ""} className={campo} /></label>
            <button className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900">Filtrar</button>
            <Link href="/auditoria" className="px-2 py-2 text-sm text-slate-500 hover:underline">Limpar</Link>
            <a href={`${apiBase}/api/auditoria/export?${qs({})}`} className="ml-auto rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Baixar CSV</a>
          </form>
          <p className="mb-2 text-xs text-slate-400">{total} registro(s){paginas > 1 ? ` · página ${pagina} de ${paginas}` : ""}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-400"><tr><th className="py-2 pr-3">Data e hora</th><th className="pr-3">Pessoa</th><th className="pr-3">Ação</th><th className="pr-3">Alvo</th><th className="pr-3">Detalhes</th><th>IP</th></tr></thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {linhas.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-slate-400">Nenhum registro com esse filtro.</td></tr>}
                {linhas.map((l) => (
                  <tr key={String(l.seq)} className="align-top">
                    <td className="whitespace-nowrap py-2 pr-3 text-xs">{fmt(l.em)}</td>
                    <td className="pr-3">{l.atorNome ?? "—"}{l.atorCargo ? <span className="ml-1 text-xs text-slate-400">({l.atorCargo})</span> : null}</td>
                    <td className="pr-3">{rotuloAcao(l.acao)}</td>
                    <td className="pr-3">{l.alvoNome ?? "—"}</td>
                    <td className="max-w-xs break-words pr-3 text-xs text-slate-500">{l.detalhes ?? ""}</td>
                    <td className="whitespace-nowrap text-xs text-slate-400">{l.ip ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {paginas > 1 && (
            <div className="mt-3 flex gap-3 text-sm">
              {pagina > 1 && <Link className="text-indigo-600 hover:underline" href={`/auditoria?${qs({ p: String(pagina - 1) })}`}>← Mais novos</Link>}
              {pagina < paginas && <Link className="text-indigo-600 hover:underline" href={`/auditoria?${qs({ p: String(pagina + 1) })}`}>Mais antigos →</Link>}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Tudo que uma pessoa fez</h2>
          <p className="mb-3 mt-1 text-sm text-slate-500">Vale para pessoas ativas, desativadas e removidas.</p>
          <div className="flex flex-wrap gap-2">
            {pessoas.map((p) => (
              <Link key={p.id} href={`/auditoria/pessoa/${p.id}`} className={`rounded-full border px-3 py-1 text-sm hover:bg-slate-50 ${p.situacao === "ativa" ? "border-slate-200 text-slate-700" : "border-amber-300 bg-amber-50 text-amber-800"}`}>
                {p.nome}{p.situacao !== "ativa" ? ` · ${p.situacao}` : ""}
              </Link>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Arquivos mensais</h2>
          <p className="mb-3 mt-1 text-sm text-slate-500">
            Meses inteiros com mais de {DIAS_CONSULTAVEIS} dias saem do banco para um arquivo comprimido (guardado por {ANOS_RETENCAO} anos). A conferência acima também confere estes arquivos.
          </p>
          {arquivos.length === 0 ? (
            <p className="text-sm text-slate-400">Ainda não há arquivos: nada passou de {DIAS_CONSULTAVEIS} dias.</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-400"><tr><th className="py-2">Mês</th><th>Conteúdo</th><th>Registros</th><th>Criado</th><th /></tr></thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {arquivos.map((a) => (
                  <tr key={a.arquivo}>
                    <td className="py-2">{a.mes}</td><td>{a.tabela === "AuditoriaGeral" ? "Auditoria geral" : a.tabela === "CelulaLog" ? "Edições de célula" : "Créditos"}</td>
                    <td>{a.linhas}</td><td className="text-xs">{fmt(a.em)}</td>
                    <td className="text-right">{a.removidoEm ? <span className="text-xs text-slate-400">apagado pela retenção</span> : <a className="text-indigo-600 hover:underline" href={`${apiBase}/api/auditoria/arquivo/${a.arquivo}`}>Baixar</a>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}
