import test from "node:test";
import assert from "node:assert/strict";
import { responder } from "../src/lib/mcp-protocolo";

const f = [{ name: "meus_prazos", title: "Meus prazos", description: "d", inputSchema: { type: "object" }, rodar: async () => ({ prazos: [{ prazo: "X", ate: "2026-12-10" }] }) }];

test("mcp: initialize, lista e chamada de ferramenta", async () => {
  const ini = await responder({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } }, f) as { result: { protocolVersion: string; capabilities: object } };
  assert.equal(ini.result.protocolVersion, "2025-03-26");
  assert.equal(await responder({ jsonrpc: "2.0", method: "notifications/initialized" }, f), null);
  const lista = await responder({ jsonrpc: "2.0", id: 2, method: "tools/list" }, f) as { result: { tools: { name: string; annotations: { readOnlyHint: boolean } }[] } };
  assert.deepEqual(lista.result.tools.map((t) => t.name), ["meus_prazos"]);
  assert.equal(lista.result.tools[0].annotations.readOnlyHint, true);
  const usos: string[] = [];
  const call = await responder({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "meus_prazos" } }, f, async (n) => { usos.push(n); }) as { result: { content: { text: string }[] } };
  assert.match(call.result.content[0].text, /2026-12-10/);
  assert.deepEqual(usos, ["meus_prazos"]);
});

test("mcp: ferramenta não liberada e método desconhecido dão erro", async () => {
  const r = await responder({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "fila_de_correcoes" } }, f) as { error: { code: number } };
  assert.equal(r.error.code, -32602);
  const d = await responder({ jsonrpc: "2.0", id: 5, method: "resources/list" }, f) as { error: { code: number } };
  assert.equal(d.error.code, -32601);
  const inv = await responder({ id: 6, method: "ping" } as never, f) as { error: { code: number } };
  assert.equal(inv.error.code, -32600);
});

test("oauth: desafio PKCE S256 e endereço de retorno só https (ou localhost)", async () => {
  const { desafioDe, redirectValido } = await import("../src/lib/mcp-oauth");
  // exemplo do RFC 7636 (apêndice B)
  assert.equal(desafioDe("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  assert.equal(redirectValido("https://claude.ai/api/mcp/auth_callback"), true);
  assert.equal(redirectValido("http://localhost:6274/cb"), true);
  assert.equal(redirectValido("http://evil.example/cb"), false);
  assert.equal(redirectValido("javascript:alert(1)"), false);
});
