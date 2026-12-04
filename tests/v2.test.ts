import test from "node:test";
import assert from "node:assert/strict";
import { menuDo, itemDoCaminho } from "../src/components/v2/nav";

test("menu da V2: o LDR vê Meu dia e Meu rendimento, sem Gestão", () => {
  const m = menuDo(false);
  assert.deepEqual(m.map((g) => g.grupo), ["Trabalho"]);
  const titulos = m.flatMap((g) => g.itens.map((i) => i.titulo));
  assert.ok(titulos.includes("Meu dia") && titulos.includes("Meu rendimento"));
  assert.ok(!titulos.includes("Painel da equipe"));
});

test("menu da V2: o admin vê Painel e Gestão, sem as telas só do LDR", () => {
  const m = menuDo(true);
  assert.deepEqual(m.map((g) => g.grupo), ["Trabalho", "Gestão"]);
  const titulos = m.flatMap((g) => g.itens.map((i) => i.titulo));
  assert.ok(titulos.includes("Painel da equipe") && titulos.includes("Territórios"));
  assert.ok(!titulos.includes("Meu dia") && !titulos.includes("Minhas metas"));
});

test("item ativo vem do caminho, inclusive em subpáginas e com subcaminho na frente", () => {
  assert.equal(itemDoCaminho("/v2", false)?.item.titulo, "Meu dia");
  assert.equal(itemDoCaminho("/v2/bases/abc123", false)?.item.titulo, "Bases de Dados");
  assert.equal(itemDoCaminho("/ldr/v2/correcoes", false)?.item.titulo, "Correções");
  assert.equal(itemDoCaminho("/v2", true)?.item.titulo, "Painel da equipe");
  assert.equal(itemDoCaminho("/v2/territorios", false), null); // LDR não tem Territórios
  assert.equal(itemDoCaminho("/v2/nao-existe", true), null);
});

test("cada tela da V2 aponta para uma tela da V1 enquanto não fica pronta", () => {
  for (const g of menuDo(true).concat(menuDo(false))) for (const i of g.itens) assert.match(i.v1, /^\/[a-z-]+$/);
});
