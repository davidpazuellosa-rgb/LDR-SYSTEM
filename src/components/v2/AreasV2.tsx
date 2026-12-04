"use client";

// Metas da equipe por área (admin): a área da vez em destaque, a janela de "atualizada",
// a fila que o admin ordena (setas), nova área e a área de cada planilha (o sistema sugere, o admin confirma).
import { useState } from "react";
import { apiPath } from "@/lib/path";
import { useToast } from "@/components/Toast";
import SelectV2 from "@/components/v2/SelectV2";
import Icone from "@/components/v2/Icone";
import type { AreaComPct } from "@/lib/v2-areas";

type BaseArea = { id: string; nome: string; areaId: string | null; sugestao: string | null };
type Dados = { areas: AreaComPct[]; janela: number; bases: BaseArea[] };
const painel = "rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)]";
const nf = (n: number) => n.toLocaleString("pt-BR");

export default function AreasV2({ inicial }: { inicial: Dados }) {
  const toast = useToast();
  const [d, setD] = useState(inicial);
  const [nova, setNova] = useState<{ nome: string; meta: string } | null>(null);
  const [soSemArea, setSoSemArea] = useState(true);

  async function mudar(corpo: object, ok?: string) {
    const r = await fetch(apiPath("/api/v2/areas"), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    if (!r?.ok) { toast.error("Não foi possível salvar.", j?.error || "Tente de novo."); return false; }
    const antes = d.areas.find((a) => a.situacao === "vez")?.id;
    setD(j);
    const depois = (j as Dados).areas.find((a) => a.situacao === "vez");
    if (depois && depois.id !== antes) toast.success(`${depois.nome} agora é a área da vez`, "A equipe recebe um aviso no sino.");
    else if (ok) toast.success(ok, "");
    return true;
  }
  function mover(i: number, dir: -1 | 1) {
    const ids = d.areas.map((a) => a.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    mudar({ ordem: ids });
  }

  const vez = d.areas.find((a) => a.situacao === "vez");
  const prox = d.areas.find((a) => a.situacao === "fila");
  const falta = vez ? Math.max(0, Math.ceil((vez.linhas * vez.metaPct) / 100) - vez.atualizadas) : 0;
  const opcoesArea = [{ valor: "", rotulo: "Sem área" }, ...d.areas.map((a) => ({ valor: a.id, rotulo: a.nome }))];
  const bases = d.bases.filter((b) => !soSemArea || !b.areaId);
  const semArea = d.bases.filter((b) => !b.areaId).length;

  return (
    <div className="mx-auto grid max-w-[1200px] gap-4">
      <section className="grid items-center gap-6 rounded-2xl bg-[var(--v2-pri)] px-6 py-5 text-[var(--v2-pri-txt)] lg:grid-cols-[auto_minmax(0,1fr)_auto_auto]">
        <span className="grid h-[52px] w-[52px] place-items-center rounded-[14px] bg-white/15"><Icone nome={(vez?.icone as "casa") || "alvo"} tamanho={24} /></span>
        <div>
          <small className="block text-[11px] uppercase tracking-[0.06em] opacity-70">{vez ? "Da vez agora" : "Fila concluída"}</small>
          <h2 className="mb-2.5 mt-0.5 text-[22px] font-bold">{vez ? vez.nome : "Todas as áreas estão na meta"}</h2>
          {vez && (
            <div className="flex max-w-[440px] items-center gap-3">
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20"><i className="block h-full rounded-full bg-white" style={{ width: `${Math.min(100, (vez.pct / vez.metaPct) * 100)}%` }} /></span>
              <span className="whitespace-nowrap text-[12.5px] opacity-90"><b>{vez.pct}%</b> atualizado · meta {vez.metaPct}%</span>
            </div>
          )}
        </div>
        {vez && <div className="border-white/20 lg:border-l lg:pl-6"><b className="block text-[20px]">{nf(falta)}</b><small className="text-xs opacity-75">linhas para bater a meta</small></div>}
        {vez && <div className="border-white/20 lg:border-l lg:pl-6"><b className="block text-[20px]">{prox?.nome || "—"}</b><small className="text-xs opacity-75">Próxima da vez</small></div>}
      </section>

      <div className="flex flex-wrap items-center gap-2.5">
        <span className="text-[12.5px] text-[var(--v2-mudo)]">Conta como atualizada a linha confirmada nos últimos</span>
        <div role="group" aria-label="Janela" className="inline-flex rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-[3px]">
          {[3, 6, 12].map((m) => (
            <button key={m} type="button" aria-pressed={d.janela === m} onClick={() => mudar({ janela: m })}
              className={`h-8 rounded-lg px-3 font-medium ${d.janela === m ? "bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "text-[var(--v2-mudo)] hover:text-[var(--v2-tinta)]"}`}>{m} meses</button>
          ))}
        </div>
        <span className="flex-1" />
        <button type="button" onClick={() => setNova({ nome: "", meta: "90" })} className="inline-flex h-[38px] items-center gap-2 rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)]">+ Nova área</button>
      </div>

      {nova && (
        <div className={`${painel} flex flex-wrap items-end gap-3 p-4`}>
          <label className="grid gap-1 text-xs text-[var(--v2-mudo)]">Nome da área<input value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} className="h-[38px] w-64 rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3 text-[var(--v2-texto)] outline-none focus:border-[var(--v2-pri)]" placeholder="Ex.: Assistência social" /></label>
          <label className="grid gap-1 text-xs text-[var(--v2-mudo)]">Meta (%)<input value={nova.meta} onChange={(e) => setNova({ ...nova, meta: e.target.value.replace(/\D/g, "").slice(0, 3) })} className="h-[38px] w-24 rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3 text-[var(--v2-texto)] outline-none focus:border-[var(--v2-pri)]" inputMode="numeric" /></label>
          <button type="button" onClick={async () => { if (await mudar({ nova: { nome: nova.nome, metaPct: Number(nova.meta) } }, "Área adicionada no fim da fila")) setNova(null); }} className="h-[38px] rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)]">Adicionar ao fim da fila</button>
          <button type="button" onClick={() => setNova(null)} className="h-[38px] rounded-[10px] border border-[var(--v2-linha)] px-3.5 text-[var(--v2-mudo)]">Cancelar</button>
        </div>
      )}

      <div className={`${painel} overflow-x-auto`}>
        <table className="v2-tabela w-full text-left">
          <thead><tr>{["Ordem", "Área", "Atualizadas", "Progresso", "Meta", "Situação", ""].map((t) => <th key={t} className="whitespace-nowrap border-b border-[var(--v2-linha)] px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--v2-fraco)]">{t}</th>)}</tr></thead>
          <tbody>
            {d.areas.map((a, i) => (
              <tr key={a.id} className={`border-b border-[var(--v2-linha)] last:border-0 ${a.situacao === "vez" ? "bg-[var(--v2-pri-suave)]" : ""}`}>
                <td className="px-3 py-2.5"><span className={`grid h-6 w-6 place-items-center rounded-[7px] text-[11.5px] font-bold ${a.situacao === "vez" ? "bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "bg-[var(--v2-hover)] text-[var(--v2-mudo)]"}`}>{i + 1}</span></td>
                <td className="px-3 py-2.5"><span className="flex items-center gap-2.5 font-semibold text-[var(--v2-tinta)]"><Icone nome={(a.icone as "casa") || "banco"} tamanho={16} />{a.nome}</span></td>
                <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{nf(a.atualizadas)} de {nf(a.linhas)}</td>
                <td className="px-3 py-2.5"><div className="flex min-w-[170px] items-center gap-2.5"><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--v2-hover)]"><i className={`block h-full rounded-full ${a.pct >= a.metaPct ? "bg-[var(--v2-verde)]" : "bg-[var(--v2-pri)]"}`} style={{ width: `${a.pct}%` }} /></span><span className="w-9 text-xs text-[var(--v2-mudo)]">{a.pct}%</span></div></td>
                <td className="px-3 py-2.5">{a.metaPct}%</td>
                <td className="px-3 py-2.5">
                  {a.situacao === "ok" ? <span className="rounded-full bg-[var(--v2-verde-suave)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--v2-verde)]">Na meta</span>
                    : a.situacao === "vez" ? <span className="rounded-full bg-[var(--v2-pri)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--v2-pri-txt)]">Da vez</span>
                    : <span className="rounded-full bg-[var(--v2-hover)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--v2-mudo)]">{a.posicao === 1 ? "Próxima" : `${a.posicao}ª na fila`}</span>}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right">
                  <button type="button" disabled={i === 0} onClick={() => mover(i, -1)} aria-label={`Subir ${a.nome}`} title="Subir na fila" className="mr-1 h-8 w-8 rounded-lg text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)] disabled:opacity-30">↑</button>
                  <button type="button" disabled={i === d.areas.length - 1} onClick={() => mover(i, 1)} aria-label={`Descer ${a.nome}`} title="Descer na fila" className="h-8 w-8 rounded-lg text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)] disabled:opacity-30">↓</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section aria-labelledby="ar-bases">
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <h3 id="ar-bases" className="font-semibold text-[var(--v2-tinta)]">Área de cada planilha</h3>
          <span className="text-[12.5px] text-[var(--v2-mudo)]">{semArea ? `${semArea} sem área — confira a sugestão e confirme` : "Todas as planilhas têm área"}</span>
          <span className="flex-1" />
          <label className="flex items-center gap-2 text-[12.5px] text-[var(--v2-mudo)]"><input type="checkbox" checked={soSemArea} onChange={(e) => setSoSemArea(e.target.checked)} className="accent-[var(--v2-pri)]" />Só as sem área</label>
        </div>
        <div className={`${painel} overflow-x-auto`}>
          <table className="v2-tabela w-full text-left">
            <tbody>
              {bases.length === 0 && <tr><td className="px-3 py-6 text-center text-[var(--v2-fraco)]">Nada para conferir.</td></tr>}
              {bases.slice(0, 200).map((b) => {
                const sugerida = d.areas.find((a) => a.id === b.sugestao);
                return (
                  <tr key={b.id} className="border-b border-[var(--v2-linha)] last:border-0">
                    <td className="px-3 py-2 font-medium text-[var(--v2-tinta)]">{b.nome}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-[var(--v2-mudo)]">{!b.areaId && sugerida ? `Sugestão: ${sugerida.nome}` : ""}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      {!b.areaId && sugerida && <button type="button" onClick={() => mudar({ base: { id: b.id, areaId: sugerida.id } })} className="mr-2 h-[34px] rounded-[10px] bg-[var(--v2-pri)] px-3 text-xs font-semibold text-[var(--v2-pri-txt)]">Confirmar {sugerida.nome}</button>}
                      <SelectV2 rotulo={`Área de ${b.nome}`} valor={b.areaId || ""} opcoes={opcoesArea} aoMudar={(v) => mudar({ base: { id: b.id, areaId: v || null } })} largura={170} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
