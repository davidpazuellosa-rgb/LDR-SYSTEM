import test from "node:test";
import assert from "node:assert/strict";
import { padronizarNome, problemasDaLinha } from "../src/lib/v2-saude";

test("saúde: padronizar nome e achar problemas da linha", () => {
  assert.equal(padronizarNome("joão  DA silva"), "João da Silva");
  const tipos = problemasDaLinha({ cidade: "Natal", emailInstitucional: "contato@prefeitura,com", telefonePrefeitura: "3218-9000", whatsapp: "Não possui", siteOficial: "-", nomePrefeito: "MARIA DE SOUZA", secretariaAdmin: " Adm  " }).map((p) => p.tipo).sort();
  assert.deepEqual(tipos, ["email", "espacos", "nome", "telefone", "tracos"]);
  assert.deepEqual(problemasDaLinha({ cidade: "Natal", emailInstitucional: "a@b.com", telefonePrefeitura: "(84) 3232-0000", nomePrefeito: "Ana Lima", siteOficial: "natal.rn.gov.br" }), []);
});
