// Abas da V2, como num navegador (regras puras, testáveis).
//  - O menu troca a página da aba ATUAL; "+" abre uma aba nova (no início); Ctrl/Cmd+clique abre o
//    item numa aba nova; × fecha (a última nunca fecha: volta para o início).
//  - As abas ficam guardadas neste navegador e voltam quando a pessoa reabre o sistema.
export type AbaV2 = { url: string; titulo: string };
export type EstadoAbas = { abas: AbaV2[]; atual: number };
export const MAX_ABAS = 12;

export function normalizar(e: EstadoAbas | null | undefined, inicio: AbaV2): EstadoAbas {
  const abas = (e?.abas || []).filter((a) => a && typeof a.url === "string" && a.url.startsWith("/v2")).slice(0, MAX_ABAS);
  if (!abas.length) return { abas: [inicio], atual: 0 };
  return { abas, atual: Math.min(Math.max(0, e?.atual ?? 0), abas.length - 1) };
}
export function trocarAtual(e: EstadoAbas, aba: AbaV2): EstadoAbas {
  const abas = e.abas.slice();
  abas[e.atual] = aba;
  return { abas, atual: e.atual };
}
export function abrirNova(e: EstadoAbas, aba: AbaV2): EstadoAbas {
  if (e.abas.length >= MAX_ABAS) return trocarAtual(e, aba);
  return { abas: [...e.abas, aba], atual: e.abas.length };
}
export function fechar(e: EstadoAbas, i: number, inicio: AbaV2): EstadoAbas {
  const abas = e.abas.filter((_, j) => j !== i);
  if (!abas.length) return { abas: [inicio], atual: 0 };
  let atual = e.atual;
  if (i < e.atual || (i === e.atual && e.atual === abas.length)) atual = e.atual - 1;
  return { abas, atual: Math.max(0, Math.min(atual, abas.length - 1)) };
}
