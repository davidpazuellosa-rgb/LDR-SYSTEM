import { auth } from "@/auth";
import { dadosMinhasMetas } from "@/lib/v2-ldr";
import { Painel, Barra, Selo, Rodape, nf } from "@/components/v2/painel";

export const dynamic = "force-dynamic";

// Minhas metas (V2), como na maquete: Hoje, Semana e Mês (o que existir) e o seu território.
export default async function MinhasMetasPagina() {
  const session = await auth();
  const meId = (session?.user as { id?: string } | undefined)?.id || "";
  const { grupos, territorio, refeitasHoje } = await dadosMinhasMetas(meId);
  return (
    <div className="mx-auto grid max-w-[1280px] gap-4">
      {grupos.length === 0 ? (
        <Painel><p className="py-8 text-center text-[var(--v2-fraco)]">Você ainda não tem meta. O administrador define as metas em Gestão › Metas.</p></Painel>
      ) : (
        <div className={`grid gap-4 ${grupos.length > 1 ? "md:grid-cols-2" : ""} ${grupos.length > 2 ? "xl:grid-cols-3" : ""}`}>
          {grupos.map((g) => {
            const bateu = g.alvo > 0 && g.feito >= g.alvo;
            return (
              <Painel key={g.prazo} titulo={g.titulo}>
                <div className="text-[27px] font-semibold tabular-nums text-[var(--v2-tinta)]">{nf(g.feito)}<span className="text-[15px] font-normal text-[var(--v2-fraco)]"> / {nf(g.alvo)}</span></div>
                <div className="my-2.5"><Barra pct={g.alvo ? (g.feito / g.alvo) * 100 : 0} verde={bateu} /></div>
                {g.itens.length > 1 && (
                  <ul className="mt-2 grid gap-1 text-[12.5px] text-[var(--v2-mudo)]">
                    {g.itens.map((i, n) => <li key={`${i.rotulo}-${n}`} className="flex justify-between gap-3"><span className="truncate">{i.rotulo}</span><span className="tabular-nums">{nf(i.feito)}/{nf(i.alvo)}</span></li>)}
                  </ul>
                )}
                <Rodape>{bateu ? "Meta batida" : `Projeção no ritmo atual: ${nf(g.projecao)} · ${nf(Math.max(0, g.alvo - g.feito))} para bater`}</Rodape>
              </Painel>
            );
          })}
        </div>
      )}
      <Painel titulo="Seu território">
        {territorio.length === 0 ? <p className="text-[var(--v2-fraco)]">Nenhuma planilha atribuída a você nas metas.</p> : (
          <div className="flex flex-wrap gap-2">{territorio.map((t, n) => <Selo key={`${t.rotulo}-${n}`} cor="b">{t.rotulo} · {nf(t.cidades)} {t.cidades === 1 ? "cidade" : "cidades"}</Selo>)}</div>
        )}
        <Rodape>Definido pelo administrador nas metas.{refeitasHoje > 0 ? ` Refeitas hoje: ${refeitasHoje} (crédito de volta, sem somar na meta).` : ""}</Rodape>
      </Painel>
    </div>
  );
}
