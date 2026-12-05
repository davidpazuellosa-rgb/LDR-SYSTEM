import test from "node:test";
import assert from "node:assert/strict";
import { viraMetaV1, janela, validarEntrada } from "../src/lib/v2-metas";

test("metas v2: quais viram meta da V1", () => {
  const b = { periodo: "semana" as const, para: "todos" as const, conta: "linhas" as const, baseId: "b1", campanha: null };
  assert.equal(viraMetaV1(b), true);
  assert.equal(viraMetaV1({ ...b, para: "grupo" }), false); // equipe somando: só V2
  assert.equal(viraMetaV1({ ...b, periodo: "data" }), false); // até uma data: só V2
  assert.equal(viraMetaV1({ ...b, baseId: null }), false); // sem planilha: só V2
  assert.equal(viraMetaV1({ ...b, conta: "correcoes", baseId: null, campanha: "C1" }), true);
});

test("metas v2: janela de 'até uma data' vai da criação ao fim do dia final", () => {
  const j = janela({ periodo: "data", ate: "2026-12-10", criadoEm: "2026-12-04T15:00:00" }, new Date("2026-12-05T10:00"));
  assert.equal(j.inicio.getDate(), 4);
  assert.equal(j.fim.getTime(), new Date(2026, 11, 11).getTime());
});

test("metas v2: entrada inválida é recusada com mensagem", () => {
  assert.equal(validarEntrada({ nome: "", conta: "linhas", qtd: 5, periodo: "dia", para: "todos" }).ok, false);
  const c = validarEntrada({ nome: "X", conta: "creditos", qtd: 5, periodo: "dia", para: "todos" });
  assert.ok(!c.ok && /Créditos/.test(c.erro));
  assert.equal(validarEntrada({ nome: "X", conta: "linhas", qtd: 5, periodo: "data", para: "todos" }).ok, false);
  assert.equal(validarEntrada({ nome: "X", conta: "linhas", qtd: 5, periodo: "dia", para: "marcadas", pessoas: [] }).ok, false);
  const ok = validarEntrada({ nome: " Meta ", conta: "linhas", qtd: "30", periodo: "dia", para: "todos", estado: "Bahia" });
  assert.ok(ok.ok && ok.e.nome === "Meta" && ok.e.qtd === 30 && ok.e.estado === "BA");
});
