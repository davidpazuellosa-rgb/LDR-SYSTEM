// Protocolo MCP (JSON-RPC 2.0 por HTTP, sem streaming): initialize, ping, tools/list e tools/call.
// Puro quanto ao transporte: a rota /api/mcp autentica e passa as ferramentas que a chave libera.

export type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
export type FerramentaMcp = { name: string; title: string; description: string; inputSchema: Record<string, unknown>; rodar: (args: Record<string, unknown>) => Promise<unknown>; escrita?: boolean };
export const VERSOES = ["2025-06-18", "2025-03-26", "2024-11-05"];

const erro = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const ok = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id: id ?? null, result });

// Devolve a resposta (ou null para notificações, que não têm resposta).
export async function responder(m: Rpc, ferramentas: FerramentaMcp[], aoUsar?: (nome: string, ok: boolean) => Promise<void>): Promise<object | null> {
  if (!m || typeof m !== "object" || m.jsonrpc !== "2.0" || typeof m.method !== "string") return erro(m?.id, -32600, "Requisição inválida");
  const notificacao = m.id === undefined;
  switch (m.method) {
    case "initialize": {
      const pedida = String(m.params?.protocolVersion || "");
      return ok(m.id, {
        protocolVersion: VERSOES.includes(pedida) ? pedida : VERSOES[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "LDR Hub", version: "1.0.0" },
        instructions: "Ferramentas do LDR Hub (SASI): os dados da própria pessoa (metas, prazos, linhas a preencher, correções) e, para administradores, a equipe toda. As ferramentas que gravam (criar_prazo, concluir_prazo, criar_meta) só gravam com o código de confirmação que a prévia devolve, depois que a pessoa aprovar a prévia. Datas em AAAA-MM-DD.",
      });
    }
    case "notifications/initialized":
    case "notifications/cancelled":
      return null;
    case "ping":
      return ok(m.id, {});
    case "tools/list":
      return ok(m.id, { tools: ferramentas.map((f) => ({ name: f.name, title: f.title, description: f.description, inputSchema: f.inputSchema, annotations: f.escrita ? { readOnlyHint: false, destructiveHint: false } : { readOnlyHint: true } })) });
    case "tools/call": {
      const nome = String(m.params?.name || "");
      const f = ferramentas.find((x) => x.name === nome);
      if (!f) return erro(m.id, -32602, `Ferramenta desconhecida ou não liberada para esta chave: ${nome}`);
      try {
        const args = m.params?.arguments && typeof m.params.arguments === "object" ? (m.params.arguments as Record<string, unknown>) : {};
        const dados = await f.rodar(args);
        await aoUsar?.(nome, true);
        return ok(m.id, { content: [{ type: "text", text: JSON.stringify(dados, null, 2) }], structuredContent: dados });
      } catch (e) {
        await aoUsar?.(nome, false);
        return ok(m.id, { content: [{ type: "text", text: `Não foi possível concluir agora: ${(e as Error).message}` }], isError: true });
      }
    }
    default:
      return notificacao ? null : erro(m.id, -32601, `Método não suportado: ${m.method}`);
  }
}
