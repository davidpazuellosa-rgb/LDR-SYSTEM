import { podePessoa } from "@/lib/permissoes-pessoa";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { currentRole } from "@/lib/current-role";
import { contarLixeira } from "@/lib/lixeira";
import { prisma } from "@/lib/prisma";
import PageHeader from "@/components/PageHeader";
import NovoOrgaoButton from "@/components/NovoOrgaoButton";
import ProximasBasesButton from "@/components/ProximasBasesButton";
import { listarEspera } from "@/lib/espera";
import CardMenu from "@/components/CardMenu";
import BasesBusca from "@/components/BasesBusca";
import ValidacaoResumo, { type ValidacaoContagem } from "@/components/ValidacaoResumo";
import RegioesGrid from "@/components/RegioesGrid";
import { isCompleteVisivel, customsCompletos, isRowVazia, pctOf, tier, tipoOrgao, regiaoCanonica, regiaoEfetiva, regiaoDoNomeDaBase, REGIOES_BRASIL, type ReqRow } from "@/lib/completude";
import { parseCustomCols, ensureContactCustomTable } from "@/lib/custom-columns";
import { parseHiddenCols } from "@/lib/base-columns";
import { colunaValidacao, validacaoAtiva, valorDeValidacao } from "@/lib/validacao";

export const dynamic = "force-dynamic";

// Página de Bases em 3 níveis:
//   1. /bases               → cards por TIPO de órgão (Prefeitura, Secretaria de Educação…)
//   2. /bases?tipo=<tipo>    → cards por REGIÃO/planilha (cada base = uma planilha)
//   3. /bases/[id]           → abre a planilha daquela região
// A régua de conclusão + cores ficam em @/lib/completude (compartilhado).

type ContactRow = ReqRow & { id: string; baseId: string; regiao: string | null };
type RegiaoAgg = { regiao: string; total: number; done: number; val?: ValidacaoContagem };
type BaseAgg = { total: number; done: number; regioes: Map<string, RegiaoAgg>; val?: ValidacaoContagem };
const somaVal = (a: ValidacaoContagem | undefined, b: ValidacaoContagem | undefined): ValidacaoContagem | undefined =>
  !a ? b : !b ? a : { sim: a.sim + b.sim, nao: a.nao + b.nao, aValidar: a.aValidar + b.aValidar };

// Ícone por tipo de órgão (nível 1). Cai no genérico de banco para tipos novos.
function TipoIcon({ tipo }: { tipo: string }) {
  if (tipo === "Secretaria de Educação")
    return (
      <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M22 10 12 5 2 10l10 5 10-5Z" strokeLinejoin="round" />
        <path d="M6 12v5c0 1 2.7 2.5 6 2.5s6-1.5 6-2.5v-5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  if (tipo === "Prefeitura")
    return (
      <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M3 21h18M4 21V10l8-5 8 5v11" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M9 21v-6h6v6M9 11h.01M15 11h.01" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  return (
    <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <ellipse cx="12" cy="5" rx="8" ry="3" />
      <path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5" />
      <path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
    </svg>
  );
}

// Ordem preferida dos tipos no nível 1; tipos novos vão para o fim, em ordem alfabética.
const TIPO_ORDER = ["Prefeitura", "Secretaria de Educação", "Secretaria de Saúde", "SENAI"];
const tipoRank = (t: string) => {
  const i = TIPO_ORDER.indexOf(t);
  return i === -1 ? TIPO_ORDER.length : i;
};

export default async function BasesPage({
  searchParams,
}: {
  searchParams: Promise<{ tipo?: string }>;
}) {
  const { tipo } = await searchParams;

  // Pré-vendedor não acessa Bases de Dados (cargo lido do banco — sem re-login).
  const session = await auth();
  const papel = await currentRole(session);
  if (papel === "prevendedor") redirect("/dashboard");
  const podeApagar = await podePessoa((session?.user as { id?: string } | undefined)?.id, papel, "contacts.delete");
  const naLixeira = podeApagar ? await contarLixeira() : 0;
  const espera = tipo ? [] : await listarEspera();

  // Independentes entre si — buscar junto corta o tempo pela metade nesta página.
  const [bases, contacts] = await Promise.all([
    prisma.base.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.contact.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        baseId: true,
        regiao: true,
        cidade: true,
        estado: true,
        telefonePrefeitura: true,
        emailInstitucional: true,
        nomePrefeito: true,
        whatsapp: true,
        siteOficial: true,
      },
    }) as Promise<ContactRow[]>,
  ]);

  // Colunas personalizadas contam na conclusão: chaves por base + valores por contato.
  // Coluna oculta/excluída NÃO conta (mesma regra da planilha) — antes o card exigia as
  // 7 colunas padrão mesmo escondidas e ficava 0% enquanto a planilha mostrava 102/102.
  const ocultasDe = new Map(bases.map((b) => [b.id, new Set(parseHiddenCols(b.headers as Record<string, unknown> | null))]));
  const baseKeys = new Map(bases.map((b) => [b.id, parseCustomCols(b.headers as Record<string, unknown> | null).filter((c) => c.sistema !== "validacao").map((c) => c.key).filter((k) => !ocultasDe.get(b.id)!.has(k))]));
  const customByContact = new Map<string, Record<string, string>>();
  if ([...baseKeys.values()].some((ks) => ks.length)) {
    await ensureContactCustomTable();
    const cv = await prisma.contactCustomValue.findMany({ select: { contactId: true, colKey: true, valor: true } });
    for (const r of cv) {
      const m = customByContact.get(r.contactId) ?? {};
      m[r.colKey] = r.valor ?? "";
      customByContact.set(r.contactId, m);
    }
  }

  // Planilhas com validação ligada: valor Sim/Não/– de cada contato (só dessas planilhas).
  const valKeyDe = new Map<string, string>();
  for (const b of bases) {
    const h = b.headers as Record<string, unknown> | null;
    const col = validacaoAtiva(h) ? colunaValidacao(h) : null;
    if (col) valKeyDe.set(b.id, col.key);
  }
  const valorValidado = new Map<string, string>();
  if (valKeyDe.size) {
    await ensureContactCustomTable();
    const vv = await prisma.contactCustomValue.findMany({ where: { colKey: { in: [...new Set(valKeyDe.values())] } }, select: { contactId: true, valor: true } });
    for (const r of vv) valorValidado.set(r.contactId, r.valor ?? "");
  }

  const nomeDaBase = new Map(bases.map((b) => [b.id, b.name]));
  const agg = new Map<string, BaseAgg>(bases.map((b) => [b.id, { total: 0, done: 0, regioes: new Map() }]));
  for (const c of contacts) {
    const b = agg.get(c.baseId);
    if (!b) continue;
    // Linhas ainda em branco (as que toda planilha nova já ganha) não entram na
    // conta — senão uma planilha recém-criada apareceria como 0% em vez de vazia.
    if (isRowVazia(c as unknown as Record<string, unknown>, customByContact.get(c.id))) continue;
    const ok = isCompleteVisivel(c, ocultasDe.get(c.baseId) ?? []) && customsCompletos(baseKeys.get(c.baseId) ?? [], customByContact.get(c.id));
    b.total += 1;
    if (ok) b.done += 1;
    const reg = regiaoEfetiva(c.regiao, nomeDaBase.get(c.baseId) ?? "");
    const s = b.regioes.get(reg) ?? { regiao: reg, total: 0, done: 0 };
    s.total += 1;
    if (ok) s.done += 1;
    if (valKeyDe.has(c.baseId)) {
      const k = valorDeValidacao(valorValidado.get(c.id));
      const um: ValidacaoContagem = { sim: k === "sim" ? 1 : 0, nao: k === "nao" ? 1 : 0, aValidar: k ? 0 : 1 };
      b.val = somaVal(b.val, um);
      s.val = somaVal(s.val, um);
    }
    b.regioes.set(reg, s);
  }

  // ─── Nível 1: cards por tipo de órgão ────────────────────────────────────
  if (!tipo) {
    type TipoAgg = { tipo: string; total: number; done: number; planilhas: number; val?: ValidacaoContagem };
    const tipos = new Map<string, TipoAgg>();
    for (const b of bases) {
      const t = tipoOrgao(b.name);
      const a = agg.get(b.id)!;
      const e = tipos.get(t) ?? { tipo: t, total: 0, done: 0, planilhas: 0 };
      e.total += a.total;
      e.done += a.done;
      e.planilhas += 1;
      e.val = somaVal(e.val, a.val);
      tipos.set(t, e);
    }
    const lista = [...tipos.values()].sort(
      (x, y) => tipoRank(x.tipo) - tipoRank(y.tipo) || x.tipo.localeCompare(y.tipo)
    );

    return (
      <>
        <PageHeader title="Bases de Dados" />
        <div className="space-y-5 p-8">
          <BasesBusca
            resumo={null}
            acoes={
              <>
                <ProximasBasesButton inicial={espera} />
                {podeApagar && (
                  <Link href="/bases/lixeira" className="flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-600 hover:bg-slate-50">
                    Lixeira{naLixeira > 0 ? ` (${naLixeira})` : ""}
                  </Link>
                )}
                <NovoOrgaoButton />
              </>
            }
            nenhum={
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500 shadow-sm">
                Nenhuma base ainda. Clique em <strong>+ Nova base</strong> para começar.
              </div>
            }
            itens={lista.map((e) => {
              const pct = pctOf(e.done, e.total);
              const t = tier(pct);
              return {
                key: e.tipo,
                nome: e.tipo,
                situacao: e.total > 0 ? t.label : "Não iniciado",
                pct,
                total: e.total,
                planilhas: e.planilhas,
                done: e.done,
                val: e.val,
                href: `/bases?tipo=${encodeURIComponent(e.tipo)}`,
                cor: { bar: t.bar, text: t.text, chip: t.chip },
                menu: <CardMenu kind="orgao" nome={e.tipo} contatos={e.total} />,
                node: (
                  <div className="relative">
                  <CardMenu kind="orgao" nome={e.tipo} contatos={e.total} />
                  <Link
                    href={`/bases?tipo=${encodeURIComponent(e.tipo)}`}
                    className={`group flex h-full flex-col rounded-2xl border border-l-4 border-slate-200 ${t.borderL} bg-white p-5 shadow-sm transition hover:shadow-md`}
                  >
                    <div className="flex items-center gap-3 pr-8">
                      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
                        <TipoIcon tipo={e.tipo} />
                      </span>
                      <div className="min-w-0">
                        <h3 className="break-words font-semibold text-slate-800">{e.tipo}</h3>
                        <p className="text-xs text-slate-400">
                          {e.planilhas} {e.planilhas === 1 ? "planilha" : "planilhas"}
                        </p>
                      </div>
                    </div>

                    {e.total > 0 && (
                      <div className="mt-4">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className={`text-2xl font-bold ${t.text}`}>{pct}%</span>
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${t.chip}`}>{t.label}</span>
                        </div>
                        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100">
                          <div className={`h-full rounded-full ${t.bar}`} style={{ width: `${Math.max(2, pct)}%` }} />
                        </div>
                        <p className="mt-1.5 text-xs text-slate-400">
                          {e.done.toLocaleString("pt-BR")} de {e.total.toLocaleString("pt-BR")} preenchidos
                        </p>
                        {e.val && <ValidacaoResumo v={e.val} />}
                      </div>
                    )}

                    <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                      <span className="text-sm text-slate-500">
                        <strong className="font-semibold text-slate-800">{e.total.toLocaleString("pt-BR")}</strong>{" "}
                        {e.total === 1 ? "contato" : "contatos"}
                      </span>
                    </div>
                  </Link>
                  </div>
                ),
              };
            })}
          />
        </div>
      </>
    );
  }

  // ─── Nível 2: as 5 regiões do Brasil para este órgão ─────────────────────
  // Mostra SEMPRE as 5 regiões (mesmo sem planilha). Os dados vêm dos contatos;
  // bases vazias entram pela região do nome ("{Órgão} - {Região}").
  const ehAvulsa = (b: (typeof bases)[number]) => (b.headers as Record<string, unknown> | null)?.__avulsa__ === true;
  const doTipoTodas = bases.filter((b) => tipoOrgao(b.name) === tipo);
  const doTipo = doTipoTodas.filter((b) => !ehAvulsa(b));
  // Planilhas avulsas: dentro do órgão, sem região (listadas à parte, abaixo das regiões).
  const avulsas = doTipoTodas.filter(ehAvulsa).map((b) => {
    const a = agg.get(b.id)!;
    return { id: b.id, nome: b.name.slice(b.name.indexOf(" - ") + 3), total: a.total, done: a.done, validacao: a.val };
  }).sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR"));
  const byReg = new Map<string, { total: number; done: number; baseId: string | null; isImport: boolean; val?: ValidacaoContagem }>();
  for (const b of doTipo) {
    const a = agg.get(b.id)!;
    // Região da planilha pelo nome ("{Órgão} - {Região}"): usada quando os contatos não têm
    // região nos campos do sistema (planilhas que nascem sem colunas padrão, ex.: Defensoria).
    const regiaoDoNome = regiaoDoNomeDaBase(b.name);
    if (a.regioes.size > 0) {
      for (const s of a.regioes.values()) {
        const r = regiaoCanonica(s.regiao) ?? regiaoDoNome;
        if (!r) continue;
        const cur = byReg.get(r) ?? { total: 0, done: 0, baseId: b.id, isImport: false };
        cur.total += s.total;
        cur.done += s.done;
        cur.val = somaVal(cur.val, s.val);
        cur.baseId = b.id;
        cur.isImport = cur.isImport || b.source === "import";
        byReg.set(r, cur);
      }
    } else {
      const r = regiaoDoNomeDaBase(b.name);
      if (r && !byReg.has(r)) byReg.set(r, { total: 0, done: 0, baseId: b.id, isImport: b.source === "import" });
    }
  }
  const regioesCards = REGIOES_BRASIL.map((r) => {
    const e = byReg.get(r);
    return {
      regiao: r as string,
      total: e?.total ?? 0,
      done: e?.done ?? 0,
      validacao: e?.val,
      baseId: e?.baseId ?? null,
      titulo: e?.baseId
        ? String((bases.find((b) => b.id === e.baseId)?.headers as Record<string, unknown> | null)?.__titulo__ || "") || undefined
        : undefined,
      hasPlanilha: !!e && (e.total > 0 || e.isImport),
    };
  });

  return (
    <>
      <PageHeader title={tipo} trail={[{ label: "Bases de Dados", href: "/bases" }, { label: tipo }]} />
      <div className="space-y-5 p-8">
        <RegioesGrid
          admin={papel === "admin"}
          orgao={tipo}
          cards={regioesCards}
          avulsas={avulsas}
          voltar={
          <Link
            href="/bases"
            className="group inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-600 shadow-sm transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-600"
          >
            <svg className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M19 12H5m0 0 6-6m-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Tipos de órgão
          </Link>
          }
        />
      </div>
    </>
  );
}
