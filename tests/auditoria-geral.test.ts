import test from "node:test";
import assert from "node:assert/strict";
import { calcularHash, jsonEstavel, HASH_GENESIS, infoDaRequisicao, atorDaSessao, type LinhaChain } from "../src/lib/auditoria-geral";

const base = (over: Partial<LinhaChain> = {}): LinhaChain => ({
  em: new Date("2026-12-02T12:00:00.000Z"), acao: "login.ok",
  atorId: "u1", atorNome: "Ana", atorCargo: "admin",
  alvoTipo: "usuario", alvoId: "u1", alvoNome: "ana@x.com",
  detalhes: null, ip: "1.2.3.4", agente: "Chrome", ...over,
});

test("jsonEstavel: mesma informação, mesma saída, independente da ordem das chaves", () => {
  assert.equal(jsonEstavel({ b: 1, a: { d: 2, c: [3, { z: 1, y: 2 }] } }), jsonEstavel({ a: { c: [3, { y: 2, z: 1 }], d: 2 }, b: 1 }));
  assert.equal(jsonEstavel(null), "null");
});

test("calcularHash: determinístico e depende do hash anterior", () => {
  const h1 = calcularHash(HASH_GENESIS, base());
  assert.equal(h1, calcularHash(HASH_GENESIS, base()));
  assert.match(h1, /^[0-9a-f]{64}$/);
  assert.notEqual(h1, calcularHash("a".repeat(64), base()));
});

test("calcularHash: qualquer campo alterado muda o hash (adulteração é detectável)", () => {
  const h = calcularHash(HASH_GENESIS, base());
  for (const over of [
    { acao: "logout" }, { atorId: "u2" }, { atorNome: "Bia" }, { atorCargo: "ldr" }, { alvoId: "u9" },
    { alvoNome: "outro@x.com" }, { detalhes: "{\"a\":1}" }, { ip: "9.9.9.9" }, { agente: "Firefox" },
    { em: new Date("2026-12-02T12:00:00.001Z") },
  ]) {
    assert.notEqual(calcularHash(HASH_GENESIS, base(over as Partial<LinhaChain>)), h, JSON.stringify(over));
  }
});

test("cadeia: alterar ou remover um registro no meio quebra o seguinte", () => {
  const l1 = base({ acao: "login.ok" });
  const l2 = base({ acao: "exportacao", alvoTipo: "planilha" });
  const l3 = base({ acao: "usuario.desativado" });
  const h1 = calcularHash(HASH_GENESIS, l1);
  const h2 = calcularHash(h1, l2);
  const h3 = calcularHash(h2, l3);
  // cadeia íntegra
  assert.equal(calcularHash(h2, l3), h3);
  // l2 adulterado: o hash que l3 esperava não bate mais
  assert.notEqual(calcularHash(h1, { ...l2, acao: "login.ok" }), h2);
  // l2 removido: l3 foi gravado sobre h2, não sobre h1
  assert.notEqual(calcularHash(h1, l3), h3);
});

test("infoDaRequisicao: pega o primeiro IP do x-forwarded-for e corta o agente", () => {
  const req = new Request("http://x", { headers: { "x-forwarded-for": "10.0.0.1, 10.0.0.2", "user-agent": "A".repeat(500) } });
  const i = infoDaRequisicao(req);
  assert.equal(i.ip, "10.0.0.1");
  assert.equal(i.agente?.length, 200);
  assert.deepEqual(infoDaRequisicao(null), { ip: null, agente: null });
});

test("atorDaSessao", () => {
  assert.deepEqual(atorDaSessao({ user: { id: "1", name: null, email: "a@b", role: "admin" } }), { atorId: "1", atorNome: "a@b", atorCargo: "admin" });
  assert.deepEqual(atorDaSessao(null), { atorId: null, atorNome: null, atorCargo: null });
});
