// Envia muitas células (colar, limpar, desfazer, edição em massa) em BLOCOS, um de cada vez, para
// /api/contacts/salvar-lote. Antes saía um pedido por linha, todos ao mesmo tempo, e uma edição em massa
// de 1.777 células travava o servidor para a equipe toda.
import { apiPath } from "@/lib/path";

export type ItemLote = { id: string; key: string; valor: string };
export type ResultadoLote = { falhas: Map<string, string>; status?: number; erro?: string };
export const chaveLote = (i: { id: string; key: string }) => `${i.id}|${i.key}`;
export const MINIMO_LOTE = 3; // 1 ou 2 células seguem pelo caminho de uma célula

export async function salvarLote(itens: ItemLote[], tamanho = 300): Promise<ResultadoLote> {
  const falhas = new Map<string, string>();
  let status: number | undefined, erro: string | undefined;
  for (let i = 0; i < itens.length; i += tamanho) {
    const bloco = itens.slice(i, i + tamanho);
    const r = await fetch(apiPath("/api/contacts/salvar-lote"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itens: bloco.map((x) => ({ id: x.id, key: x.key, valor: x.valor || null })) }),
    }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as { falhas?: { id: string; key: string; erro: string }[]; error?: string } | null;
    if (!r?.ok) {
      status ??= r?.status;
      erro ??= d?.error || (r ? undefined : "Sem conexão com o servidor.");
      for (const x of bloco) falhas.set(chaveLote(x), erro || "Não foi possível salvar.");
      if (r?.status === 401) { for (const x of itens.slice(i + tamanho)) falhas.set(chaveLote(x), "Sessão terminou."); break; }
      continue;
    }
    for (const f of d?.falhas || []) { falhas.set(chaveLote(f), f.erro); erro ??= f.erro; }
  }
  return { falhas, status, erro };
}
