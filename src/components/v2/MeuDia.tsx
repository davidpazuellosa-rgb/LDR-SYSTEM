import Link from "next/link";
import Icone from "@/components/v2/Icone";
import type { FaixaMeta } from "@/components/v2/FaixaMetas";
import type { ProximaLinha } from "@/lib/v2-meu-dia";

// Meu dia (LDR): o que fazer agora em cima, o trabalho à esquerda, pendências e ritmo à direita.
// Seções direto no fundo; só a lista e os quadros são painéis (sem card dentro de card).
const DIA_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const painel = "rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-4";

function manchete(metas: FaixaMeta[]): { texto: React.ReactNode; feito: number; alvo: number } | null {
  const m = metas.find((x) => x.prazo === "diaria" && x.tipo === "preenchimento") || metas.find((x) => x.tipo === "preenchimento") || metas[0];
  if (!m) return null;
  const falta = Math.max(0, m.alvo - m.feito);
  const quando = m.prazo === "diaria" ? "de hoje" : m.prazo === "semanal" ? "da semana" : "do mês";
  const unidade = m.tipo === "correcao" ? "correções" : m.tipo === "validacao" ? "validações" : "linhas";
  return {
    texto: falta > 0 ? <>Faltam <b>{falta} {unidade}</b> para a meta {quando}</> : <>Meta {quando} batida!</>,
    feito: m.feito,
    alvo: m.alvo,
  };
}

export default function MeuDia({
  nome,
  saudacao,
  metas,
  proximas,
  incompletas,
  dias,
  correcoesPendentes,
}: {
  nome: string;
  saudacao: string;
  metas: FaixaMeta[];
  proximas: ProximaLinha[];
  incompletas: number;
  dias: { dia: string; n: number }[];
  correcoesPendentes: number;
}) {
  const top = manchete(metas);
  const prox = proximas[0];
  const metaDia = metas.find((x) => x.prazo === "diaria")?.alvo ?? 0;
  const maior = Math.max(metaDia, ...dias.map((d) => d.n), 1);

  return (
    <div className="mx-auto max-w-[1200px]">
      <section className="mb-4 grid items-center gap-6 rounded-2xl bg-[var(--v2-pri)] px-6 py-5 text-[var(--v2-pri-txt)] lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto]">
        <div>
          <span className="text-[12.5px] opacity-75">{saudacao}, {nome.split(" ")[0]}</span>
          <h2 className="mb-3 mt-1 text-[20px] font-semibold">{top ? top.texto : "Você ainda não tem meta definida"}</h2>
          {top && (
            <div className="flex max-w-[360px] items-center gap-3">
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20"><i className="block h-full rounded-full bg-white" style={{ width: `${top.alvo ? Math.min(100, (top.feito / top.alvo) * 100) : 0}%` }} /></span>
              <span className="whitespace-nowrap text-[12.5px] tabular-nums opacity-85">{top.feito} de {top.alvo}</span>
            </div>
          )}
        </div>
        <div className="min-w-0 border-white/20 lg:border-l lg:pl-6">
          {prox ? (
            <>
              <small className="block text-[11px] uppercase tracking-[0.06em] opacity-65">Próxima linha</small>
              <b className="my-0.5 block truncate text-[16px] font-semibold">{prox.cidade}{prox.uf ? ` · ${prox.uf}` : ""}</b>
              <span className="text-[12.5px] opacity-80">Falta {prox.faltam.slice(0, 3).join(", ")}</span>
            </>
          ) : (
            <b className="text-[15px] font-semibold">Nada pendente na sua carteira</b>
          )}
        </div>
        {prox && (
          <Link href={`/v2/bases/${prox.baseId}`} className="inline-flex h-[46px] items-center gap-2.5 whitespace-nowrap rounded-[10px] bg-[var(--v2-sup)] px-[18px] font-semibold text-[var(--v2-tinta)] hover:opacity-90">
            <Icone nome="seta" tamanho={18} />
            Continuar de onde parei
          </Link>
        )}
      </section>

      <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <section className={painel} aria-labelledby="md-prox">
          <div className="mb-2 flex items-center gap-2">
            <h3 id="md-prox" className="font-semibold text-[var(--v2-tinta)]">Próximas linhas</h3>
            <span className="flex-1" />
            <span className="rounded-full bg-[var(--v2-hover)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--v2-mudo)]">{incompletas} incompletas</span>
          </div>
          {proximas.length === 0 ? (
            <p className="py-6 text-center text-[var(--v2-fraco)]">Sem linhas pendentes nas planilhas das suas metas.</p>
          ) : (
            <ul className="v2-lista">
              {proximas.map((l) => (
                <li key={l.id} className="flex items-center gap-3 border-b border-[var(--v2-linha)] py-2.5 last:border-0">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${l.faltam.length <= 2 ? "bg-[var(--v2-ambar)]" : "bg-[var(--v2-fraco)]"}`} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <b className="block truncate font-semibold text-[var(--v2-tinta)]">{l.cidade}{l.uf ? ` · ${l.uf}` : ""}</b>
                    <small className="block truncate text-[var(--v2-mudo)]">{l.baseNome} · falta {l.faltam.slice(0, 3).join(", ")}</small>
                  </div>
                  <Link href={`/v2/bases/${l.baseId}`} className="rounded-lg border border-[var(--v2-linha)] px-2.5 py-1 text-xs font-semibold text-[var(--v2-tinta)] hover:bg-[var(--v2-hover)]">Preencher</Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="grid gap-3.5">
          <section className={painel} aria-labelledby="md-pend">
            <h3 id="md-pend" className="mb-1 font-semibold text-[var(--v2-tinta)]">Pendências</h3>
            <div className="flex items-center gap-3 py-2">
              <span className={`h-2 w-2 shrink-0 rounded-full ${correcoesPendentes ? "bg-[var(--v2-vermelho)]" : "bg-[var(--v2-verde)]"}`} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <b className="block font-semibold text-[var(--v2-tinta)]">{correcoesPendentes ? `${correcoesPendentes} correções na fila` : "Fila de correções zerada"}</b>
                <small className="text-[var(--v2-mudo)]">Telefones marcados como incorretos</small>
              </div>
              <Link href="/v2/correcoes" className="rounded-lg border border-[var(--v2-linha)] px-2.5 py-1 text-xs font-semibold text-[var(--v2-tinta)] hover:bg-[var(--v2-hover)]">Abrir fila</Link>
            </div>
          </section>

          <section className={painel} aria-labelledby="md-7d">
            <h3 id="md-7d" className="mb-3 font-semibold text-[var(--v2-tinta)]">Seus últimos 7 dias</h3>
            <div className="relative grid h-[110px] grid-cols-7 items-end gap-2 pb-[18px]" role="img" aria-label={`Linhas concluídas por dia: ${dias.map((d) => d.n).join(", ")}`}>
              {dias.map((d, i) => {
                const hoje = i === dias.length - 1;
                const bateu = metaDia > 0 && d.n >= metaDia;
                const sem = DIA_SEMANA[new Date(d.dia + "T12:00:00").getDay()];
                return (
                  <div key={d.dia} className="relative flex h-full flex-col items-center justify-end" title={`${hoje ? "Hoje (parcial)" : sem}: ${d.n} linhas`}>
                    <i className={`block w-[70%] rounded-t-[5px] rounded-b-[2px] ${bateu ? "bg-[var(--v2-verde)]" : "bg-[var(--v2-pri)]"} ${hoje ? "opacity-45" : ""}`} style={{ height: `${Math.max(2, (d.n / maior) * 100)}%` }} />
                    <span className="absolute -bottom-[18px] text-[11px] tabular-nums text-[var(--v2-fraco)]">{d.n}</span>
                  </div>
                );
              })}
              {metaDia > 0 && <div className="pointer-events-none absolute left-0 right-0 mb-[18px] border-t-[1.5px] border-dashed border-[var(--v2-ambar)]" style={{ bottom: `${(metaDia / maior) * 100}%` }} />}
            </div>
            <div className="mt-3 flex items-center gap-2 text-xs text-[var(--v2-mudo)]">
              {DIA_SEMANA[new Date(dias[0].dia + "T12:00:00").getDay()]} → hoje{metaDia > 0 ? ` · linha tracejada = meta diária (${metaDia})` : ""}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
