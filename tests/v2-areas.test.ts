import test from "node:test";
import assert from "node:assert/strict";
import { situacaoDaFila, sugerirArea } from "../src/lib/v2-areas";

test("fila de áreas: quem bateu a meta fica 'ok', a 1ª abaixo é a 'vez', o resto numerado", () => {
  const r = situacaoDaFila([
    { nome: "Saúde", pct: 93, metaPct: 90 },
    { nome: "Municipal", pct: 86, metaPct: 90 },
    { nome: "Estadual", pct: 57, metaPct: 90 },
    { nome: "Educação", pct: 40, metaPct: 85 },
  ]);
  assert.deepEqual(r.map((a) => [a.nome, a.situacao, a.posicao]), [["Saúde", "ok", 0], ["Municipal", "vez", 0], ["Estadual", "fila", 1], ["Educação", "fila", 2]]);
  assert.equal(situacaoDaFila([{ pct: 95, metaPct: 90 }]).every((a) => a.situacao === "ok"), true);
});

test("sugestão de área pelo nome da planilha (casos reais)", () => {
  assert.equal(sugerirArea("Secretaria Municipal de Saúde - Sul"), "saude");
  assert.equal(sugerirArea("Câmara Municipal - Nordeste"), "municipal");
  assert.equal(sugerirArea("Prefeituras (Municipais) - Norte"), "municipal");
  assert.equal(sugerirArea("Secretaria Estadual de Educação - Norte"), "educacao");
  assert.equal(sugerirArea("PROCON (Estadual) - Sul"), "estadual");
  assert.equal(sugerirArea("Secretaria ou Instituição Responsável pela Habitação dos Estados - Sul"), "estadual");
  assert.equal(sugerirArea("Localidades em Estado de emergência e calamidade - Sul"), null);
});
