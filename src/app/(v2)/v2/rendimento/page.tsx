import Link from "next/link";
import type { ReactNode } from "react";
import { auth } from "@/auth";
import { dadosRendimento } from "@/lib/v2-ldr";
import { minSeg, chaveDia } from "@/lib/v2-ldr-calc";
import { ROTULO_CAMPO } from "@/lib/v2-meu-dia";
import { Painel, Numero, Barra, Selo, nf } from "@/components/v2/painel";

export const dynamic = "force-dynamic";

const PER = [["7", "7 dias"], ["30", "30 dias"], ["mes", "Mês"], ["pers", "Personalizado"]] as const;
const DIA = 864e5;
const virgula = (n: number) => n.toFixed(1).replace(".", ",");
const NOME_CAMPO: Record<string, string> = { telefonePrefeitura: "Telefone da prefeitura", emailInstitucional: "E-mail institucional", nomePrefeito: "Nome do prefeito", whatsapp: "WhatsApp", siteOficial: "Site oficial" };

function periodo(sp: { per?: string; de?: string; ate?: string }) {
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const amanha = new Date(hoje.getTime() + DIA);
  const per = PER.some(([k]) => k === sp.per) ? sp.per! : "7";
  if (per === "mes") return { per, de: new Date(hoje.getFullYear(), hoje.getMonth(), 1), ate: amanha };
  if (per === "pers" && sp.de && sp.ate) {
    const de = new Date(`${sp.de}T00:00`), ate = new Date(new Date(`${sp.ate}T00:00`).getTime() + DIA);
    if (!isNaN(de.getTime()) && !isNaN(ate.getTime()) && ate > de && ate.getTime() - de.getTime() <= 92 * DIA) return { per, de, ate: ate > amanha ? amanha : ate };
  }
  const n = per === "30" ? 30 : 7;
  return { per: per === "pers" ? "pers" : per, de: new Date(amanha.getTime() - n * DIA), ate: amanha };
}

function Grafico({ v, eq, meta, de }: { v: number[]; eq: number[]; meta: number; de: Date }) {
  const W = 640, H = 210, L = 30, B = 180, T = 20, mx = Math.max(meta + 6, ...v, ...eq, 4), bw = (W - L - 10) / v.length, y = (x: number) => B - (x / mx) * (B - T);
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Linhas por dia no período">
        {[0, 0.5, 1].map((f) => { const val = Math.round(mx * f); return <g key={f}><line x1={L} x2={W - 6} y1={y(val)} y2={y(val)} stroke="var(--v2-linha)" /><text x={L - 6} y={y(val) + 4} textAnchor="end" fontSize="10" fill="var(--v2-fraco)">{val}</text></g>; })}
        {v.map((x, i) => {
          const d = new Date(de.getTime() + i * DIA), hoje = i === v.length - 1 && chaveDia(d) === chaveDia(new Date());
          return <rect key={i} x={L + i * bw + bw * 0.18} y={y(x)} width={bw * 0.64} height={B - y(x)} rx={Math.min(5, bw * 0.2)} fill={meta > 0 && x >= meta ? "var(--v2-verde)" : "var(--v2-pri)"} opacity={hoje ? 0.45 : 1}><title>{`${hoje ? "Hoje (parcial)" : d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" })}: ${x} linhas`}</title></rect>;
        })}
        {meta > 0 && <><line x1={L} x2={W - 6} y1={y(meta)} y2={y(meta)} stroke="var(--v2-ambar)" strokeDasharray="5 4" strokeWidth="1.5" /><text x={W - 8} y={y(meta) - 5} textAnchor="end" fontSize="10.5" fill="var(--v2-ambar)" fontWeight="600">meta {meta}</text></>}
        <polyline points={eq.map((x, i) => `${(L + i * bw + bw / 2).toFixed(1)},${y(x).toFixed(1)}`).join(" ")} fill="none" stroke="var(--v2-fraco)" strokeWidth="1.5" strokeDasharray="2 3" />
      </svg>
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-[var(--v2-mudo)]">
        <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-[3px] bg-[var(--v2-pri)] align-[-1px]" />Seus dias</span>
        <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-[3px] bg-[var(--v2-verde)] align-[-1px]" />Meta batida</span>
        {meta > 0 && <span><i className="mr-1.5 inline-block w-3.5 border-t-2 border-dashed border-[var(--v2-ambar)] align-middle" />Meta diária</span>}
        <span><i className="mr-1.5 inline-block w-3.5 border-t-2 border-dotted border-[var(--v2-fraco)] align-middle" />Média da equipe</span>
      </div>
    </>
  );
}

const ICONE: Record<string, ReactNode> = {
  clock: <><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></>, chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />, target: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><circle cx="12" cy="12" r=".5" /></>,
  zap: <path d="M13 3 4 14h7l-1 7 9-11h-7z" />, note: <><path d="M5 4h14v12l-4 4H5z" /><path d="M8 9h8M8 13h5" /></>,
};
const COR_IC = { g: "bg-[var(--v2-verde-suave)] text-[var(--v2-verde)]", b: "bg-[var(--v2-pri-suave)] text-[var(--v2-tinta)]", a: "bg-[var(--v2-ambar-suave)] text-[var(--v2-ambar)]", r: "bg-[var(--v2-vermelho-suave)] text-[var(--v2-vermelho)]" } as const;

export default async function RendimentoPagina({ searchParams }: { searchParams: Promise<{ per?: string; de?: string; ate?: string }> }) {
  const sp = await searchParams;
  const session = await auth();
  const meId = (session?.user as { id?: string } | undefined)?.id || "";
  const { per, de, ate } = periodo(sp);
  const r = await dadosRendimento(meId, de, ate);

  const ins: [string, keyof typeof COR_IC, ReactNode][] = [];
  if (r.faixa) ins.push(["clock", "g", <>Seu melhor horário é <b>{r.faixa.de}h às {r.faixa.ate}h</b>: {r.faixa.pct}% das suas linhas saem nessa faixa.</>]);
  if (r.fortes && r.fortes.melhor.pct > 0) ins.push(["chart", "b", <>Às <b>{r.fortes.melhor.dia}s</b> você rende {r.fortes.melhor.pct}% acima da sua média.{r.fortes.pior.pct < 0 ? ` ${r.fortes.pior.dia[0].toUpperCase()}${r.fortes.pior.dia.slice(1)}s ficam ${-r.fortes.pior.pct}% abaixo.` : ""}</>]);
  if (r.faltaSemana !== null) ins.push(["target", "a", r.faltaSemana > 0 ? <>Faltam <b>{nf(r.faltaSemana)} linhas</b> para bater a meta da semana.</> : <>Meta da semana <b>batida</b>.</>]);
  if (r.recorde > 0) ins.push(["zap", "b", <>Seu recorde no período: <b>{r.recorde} linhas</b> em um dia.</>]);
  if (r.vazios[0]?.pct > 0) ins.push(["note", "r", <>O campo que mais fica vazio na sua carteira é <b>{NOME_CAMPO[r.vazios[0].campo] || ROTULO_CAMPO[r.vazios[0].campo]}</b> ({r.vazios[0].pct}% das linhas).</>]);

  const cmp: [string, string, string, boolean | null][] = [
    ["Média por dia", virgula(r.media), virgula(r.mediaEq), r.media >= r.mediaEq],
    ["Qualidade", r.qualidade === null ? "—" : `${r.qualidade}%`, r.qualidadeEq === null ? "—" : `${r.qualidadeEq}%`, r.qualidade === null || r.qualidadeEq === null ? null : r.qualidade >= r.qualidadeEq],
    ["Tempo por linha", minSeg(r.tempo), minSeg(r.tempoEq), r.tempo === null || r.tempoEq === null ? null : r.tempo <= r.tempoEq],
    ...(r.meta > 0 ? [["Dias com meta batida", `${r.bat} de ${r.dias}`, `${r.batEq} de ${r.dias}`, r.bat >= r.batEq] as [string, string, string, boolean]] : []),
  ];
  const isoDia = (d: Date) => chaveDia(d);

  return (
    <div className="mx-auto grid max-w-[1280px] gap-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <div role="group" aria-label="Período" className="inline-flex rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-[3px]">
          {PER.map(([k, t]) => <Link key={k} href={k === "pers" ? `?per=pers&de=${isoDia(de)}&ate=${isoDia(new Date(ate.getTime() - DIA))}` : `?per=${k}`} aria-pressed={per === k} className={`inline-flex h-8 items-center rounded-lg px-3 font-medium ${per === k ? "bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "text-[var(--v2-mudo)] hover:text-[var(--v2-tinta)]"}`}>{t}</Link>)}
        </div>
        {per === "pers" && (
          <form className="flex items-center gap-2 text-[12.5px] text-[var(--v2-mudo)]">
            <input type="hidden" name="per" value="pers" />
            <label>De <input type="date" name="de" defaultValue={isoDia(de)} max={isoDia(new Date())} className="h-8 rounded-lg border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-2 text-[var(--v2-texto)]" /></label>
            <label>até <input type="date" name="ate" defaultValue={isoDia(new Date(ate.getTime() - DIA))} max={isoDia(new Date())} className="h-8 rounded-lg border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-2 text-[var(--v2-texto)]" /></label>
            <button className="h-8 rounded-lg bg-[var(--v2-pri)] px-3 font-semibold text-[var(--v2-pri-txt)]">Ver</button>
          </form>
        )}
        <span className="flex-1" />
        <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--v2-mudo)]"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>Só você vê esta página</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Numero rotulo="Linhas no período" valor={nf(r.tot)} contexto={r.dif === null ? "Sem período anterior para comparar" : <><span className={r.dif >= 0 ? "text-[var(--v2-verde)]" : "text-[var(--v2-vermelho)]"}>{r.dif >= 0 ? "▲" : "▼"} {Math.abs(r.dif)}%</span> sobre o período anterior</>} />
        <Numero rotulo="Média por dia" valor={virgula(r.media)} contexto={r.meta > 0 ? `Meta diária: ${r.meta}` : "Sem meta diária"} />
        <Numero rotulo="Dias com meta batida" valor={<>{r.bat}<small className="text-[15px] font-normal text-[var(--v2-fraco)]"> de {r.dias}</small></>} contexto={r.meta > 0 ? `${Math.round((r.bat / r.dias) * 100)}% dos dias` : "Sem meta diária"} />
        <Numero rotulo="Qualidade" valor={r.qualidade === null ? "—" : `${r.qualidade}%`} contexto="Linhas sem escrita suspeita" />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[1.65fr_1fr]">
        <Painel titulo="Linhas por dia"><Grafico v={r.v} eq={r.eq} meta={r.meta} de={de} /></Painel>
        <Painel titulo="Insights">
          {ins.length === 0 ? <p className="text-[var(--v2-fraco)]">Ainda há pouca produção no período para tirar conclusões.</p> : (
            <div className="grid gap-3">{ins.map(([ic, cor, t], i) => (
              <div key={i} className="flex items-start gap-3"><span className={`grid h-8 w-8 shrink-0 place-items-center rounded-[10px] ${COR_IC[cor]}`}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONE[ic]}</svg></span><p className="text-[13px] leading-relaxed text-[var(--v2-texto)]">{t}</p></div>
            ))}</div>
          )}
        </Painel>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Painel titulo="Qualidade do preenchimento">
          {([["Sem escrita suspeita", r.qualidade === null ? "—" : `${r.qualidade}%`, r.qualidadeEq === null ? "—" : `${r.qualidadeEq}%`], ["Refeitas", nf(r.refeitas.eu), virgula(r.refeitas.equipe)], ["Correções resolvidas", nf(r.correcoes.eu), virgula(r.correcoes.equipe)], ["Validações", nf(r.validacoes.eu), virgula(r.validacoes.equipe)]] as const).map(([k, a, e]) => (
            <div key={k} className="flex items-baseline gap-3 border-b border-[var(--v2-linha)] py-2 last:border-0"><span className="flex-1 text-[var(--v2-texto)]">{k}</span><b className="tabular-nums text-[var(--v2-tinta)]">{a}</b><small className="w-24 text-right text-[var(--v2-fraco)]">equipe {e}</small></div>
          ))}
          {r.vazios.length > 0 && <>
            <div className="mb-1.5 mt-4 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[var(--v2-fraco)]">Campos que mais ficam vazios na sua carteira</div>
            {r.vazios.slice(0, 4).map((x) => <div key={x.campo} className="grid grid-cols-[150px_1fr_40px] items-center gap-3 py-1.5 text-[12.5px]"><span className="truncate text-[var(--v2-texto)]">{NOME_CAMPO[x.campo] || x.campo}</span><Barra pct={x.pct} /><b className="text-right tabular-nums text-[var(--v2-tinta)]">{x.pct}%</b></div>)}
          </>}
        </Painel>
        <Painel titulo="Você e a equipe">
          <div className="mb-3 flex items-start gap-3 rounded-[12px] bg-[var(--v2-pri-suave)] px-4 py-3 text-[var(--v2-tinta)]">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" className="mt-0.5 shrink-0"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4" /></svg>
            <div><b className="block">{r.tot === 0 ? "Sem linhas no período ainda" : r.fatia >= 100 ? "Você está na metade de baixo da produção" : `Você está entre os ${r.fatia}% que mais produzem`}</b><small className="text-[var(--v2-mudo)]">Comparação com a média da equipe, sem nomes.</small></div>
          </div>
          <table className="w-full text-left">
            <thead><tr>{["", "Você", "Equipe", ""].map((t, i) => <th key={i} className="border-b border-[var(--v2-linha)] px-2 py-2 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--v2-fraco)]">{t}</th>)}</tr></thead>
            <tbody>{cmp.map(([k, a, b, ok]) => <tr key={k} className="border-b border-[var(--v2-linha)] last:border-0"><td className="px-2 py-2 text-[var(--v2-texto)]">{k}</td><td className="px-2 py-2"><b className="text-[var(--v2-tinta)]">{a}</b></td><td className="px-2 py-2 text-[var(--v2-mudo)]">{b}</td><td className="px-2 py-2">{ok === null ? null : ok ? <Selo cor="g">acima</Selo> : <Selo cor="a">abaixo</Selo>}</td></tr>)}</tbody>
          </table>
        </Painel>
      </div>
    </div>
  );
}
