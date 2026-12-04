import test from "node:test";
import assert from "node:assert/strict";
import { estadoDaCelula, ufSiglaEstrita } from "../src/lib/uf";

test("célula Estado: sigla e nome viram sigla, em qualquer caixa e com espaços", () => {
  for (const v of ["SE", "se", " Se ", "Sergipe", "SERGIPE ", "sergipe", "Sergipe (SE)", "piauí", "Rio  Grande do Norte"]) {
    const e = estadoDaCelula(v);
    assert.equal(e.ok, true, v);
  }
  assert.deepEqual(estadoDaCelula("SERGIPE "), { ok: true, valor: "SE" });
  assert.deepEqual(estadoDaCelula("piauí"), { ok: true, valor: "PI" });
  assert.deepEqual(estadoDaCelula("Rio  Grande do Norte"), { ok: true, valor: "RN" });
});

test("célula Estado: site, número, cidade e sigla inexistente são recusados (casos reais da Câmara Municipal - Nordeste)", () => {
  for (const v of ["http://arraial.pi.leg.br/", "https://cmdores.se.gov.br/", "7", "Aracaju", "HT", "XX"]) {
    assert.deepEqual(estadoDaCelula(v), { ok: false }, v);
    assert.equal(ufSiglaEstrita(v), null, v);
  }
});

test("célula Estado: vazio passa como vazio (a planilha decide se pode apagar)", () => {
  assert.deepEqual(estadoDaCelula(""), { ok: true, valor: "" });
  assert.deepEqual(estadoDaCelula("   "), { ok: true, valor: "" });
});
