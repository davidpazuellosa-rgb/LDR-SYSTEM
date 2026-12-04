import test from "node:test";
import assert from "node:assert/strict";

test("apiPath não confunde a V2 com um subcaminho do nginx", async () => {
  const g = globalThis as unknown as { window?: { location: { pathname: string } } };
  const { apiPath } = await import("../src/lib/path");
  for (const [pagina, esperado] of [
    ["/v2/bases/abc", "/api/contacts/1"],
    ["/v2/correcoes", "/api/contacts/1"],
    ["/bases/abc", "/api/contacts/1"],
    ["/e-ldr/bases/abc", "/e-ldr/api/contacts/1"],
  ] as const) {
    g.window = { location: { pathname: pagina } };
    assert.equal(apiPath("/api/contacts/1"), esperado, pagina);
  }
  delete g.window;
});
