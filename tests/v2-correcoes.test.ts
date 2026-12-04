import test from "node:test";
import assert from "node:assert/strict";
import { mascaraTelefone } from "../src/components/v2/CorrecoesV2";

test("máscara do novo número: fixo, celular e colado com sujeira", () => {
  assert.equal(mascaraTelefone("7933651018"), "(79) 3365-1018");
  assert.equal(mascaraTelefone("86981153400"), "(86) 98115-3400");
  assert.equal(mascaraTelefone("+55 (86) 9.8115-3400 ramal"), "(86) 98115-3400");
  assert.equal(mascaraTelefone("79"), "(79");
  assert.equal(mascaraTelefone(""), "");
});
