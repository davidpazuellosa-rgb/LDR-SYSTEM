import test from "node:test";
import assert from "node:assert/strict";
import { contarPorDia, faltandoNa } from "../src/lib/v2-meu-dia";

test("últimos 7 dias: conta por dia no fuso de Brasília, hoje por último", () => {
  const agora = new Date("2026-12-04T15:00:00Z"); // 12h em Brasília
  const datas = [
    new Date("2026-12-04T12:00:00Z"), // hoje
    new Date("2026-12-04T02:00:00Z"), // 23h do dia 3 em Brasília
    new Date("2026-12-03T14:00:00Z"),
    new Date("2026-11-20T14:00:00Z"), // fora da janela
  ];
  const r = contarPorDia(datas, agora);
  assert.equal(r.length, 7);
  assert.deepEqual(r.at(-1), { dia: "2026-12-04", n: 1 });
  assert.deepEqual(r.at(-2), { dia: "2026-12-03", n: 2 });
  assert.equal(r.reduce((a, d) => a + d.n, 0), 3);
});

test("o que falta na linha: hífen não conta, 'Não possui' conta", () => {
  const f = faltandoNa({ cidade: "Arraial", estado: "PI", telefonePrefeitura: "-", emailInstitucional: "Não possui", nomePrefeito: "", whatsapp: null, siteOficial: "http://x" });
  assert.deepEqual(f, ["telefone", "nome do responsável", "WhatsApp"]);
});
