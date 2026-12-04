import test from "node:test";
import assert from "node:assert/strict";
import { mencoesNoTexto } from "../src/lib/v2-notas";

const pessoas = [
  { id: "u1", nome: "Ana Paula" },
  { id: "u2", nome: "Vitor" },
  { id: "u3", nome: "Matheus Henrique" },
];

test("menção só vale para @Nome escrito, sem repetir, em qualquer caixa", () => {
  assert.deepEqual(mencoesNoTexto("@Ana Paula pode validar o site? @vitor também, @Ana Paula", pessoas), ["u1", "u2"]);
  assert.deepEqual(mencoesNoTexto("Ana Paula sem arroba não conta", pessoas), []);
  assert.deepEqual(mencoesNoTexto("e-mail: atendimento@camara.leg.br", pessoas), []);
});
