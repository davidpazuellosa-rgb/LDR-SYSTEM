import test from "node:test";
import assert from "node:assert/strict";
import { linhasEstaduais, linhasMunicipais, ufsDaSelecao, headersPrePronta } from "../src/lib/ibge";
import { UFS_BRASIL } from "../src/lib/uf";

test("lista do IBGE: todas as cidades, sem repetir código, 27 UFs", () => {
  const todas = linhasMunicipais(UFS_BRASIL);
  assert.ok(todas.length >= 5570 && todas.length <= 5580, `total ${todas.length}`);
  assert.equal(new Set(todas.map((l) => l.codigoIbge)).size, todas.length);
  assert.equal(new Set(todas.map((l) => l.estado)).size, 27);
  assert.ok(todas.every((l) => l.cidade && l.regiao && /^\d{7}$/.test(l.codigoIbge!)));
});

test("Manaus vem como AM / Norte / 1302603", () => {
  const m = linhasMunicipais(["AM"]).find((l) => l.cidade === "Manaus");
  assert.deepEqual(m, { cidade: "Manaus", estado: "AM", regiao: "Norte", codigoIbge: "1302603" });
});

test("seleção por região e por estado faz a união sem repetir", () => {
  const sel = ufsDaSelecao(["Sul"], ["AM", "SC"]);
  assert.deepEqual(sel, ["AM", "PR", "RS", "SC"]);
  assert.deepEqual(ufsDaSelecao([], ["XX"]), []);
});

test("estadual: 27 linhas com sigla e nome por extenso", () => {
  const e = linhasEstaduais(UFS_BRASIL);
  assert.equal(e.length, 27);
  assert.deepEqual(e.find((l) => l.estado === "AM"), { cidade: "Amazonas", estado: "AM", regiao: "Norte", codigoIbge: null });
});

test("colunas das planilhas prontas: régua de preenchimento visível, resto oculto", () => {
  const h = headersPrePronta("estadual") as { __hidden__: string[]; cidade: string };
  assert.equal(h.cidade, "Nome do estado");
  for (const k of ["cidade", "estado", "telefonePrefeitura", "emailInstitucional", "nomePrefeito", "whatsapp", "siteOficial", "regiao", "codigoIbge"]) assert.ok(!h.__hidden__.includes(k), k);
  assert.ok(h.__hidden__.includes("populacao"));
  assert.equal((headersPrePronta("municipal") as { cidade?: string }).cidade, undefined);
});
