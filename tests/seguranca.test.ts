import { test } from "node:test";
import assert from "node:assert/strict";
import { neutralizarFormula } from "../src/lib/csv-seguro";
import { csvCell } from "../src/lib/base-export";
import { segundosBloqueado, registrarFalha, limparEmail } from "../src/lib/login-limite";
import { impressaoDaSenha } from "../src/lib/sessao-senha";

test("CSV: células que viram fórmula no Excel ganham apóstrofo", () => {
  assert.equal(neutralizarFormula("=HYPERLINK(\"http://x\")"), "'=HYPERLINK(\"http://x\")");
  assert.equal(neutralizarFormula("@SOMA(A1)"), "'@SOMA(A1)");
  assert.equal(neutralizarFormula("+cmd|' /C calc'!A0"), "'+cmd|' /C calc'!A0");
  assert.equal(neutralizarFormula("-2+3+cmd"), "'-2+3+cmd");
});

test("CSV: telefone, número e texto comum ficam como estão", () => {
  assert.equal(neutralizarFormula("+55 (71) 3333-4444"), "+55 (71) 3333-4444");
  assert.equal(neutralizarFormula("-15,5"), "-15,5");
  assert.equal(neutralizarFormula("Salvador"), "Salvador");
  assert.equal(neutralizarFormula(""), "");
  assert.equal(csvCell("=1+1"), "'=1+1");
});

test("Login: trava depois de 5 falhas no e-mail e libera quando entra", () => {
  const e = `teste${Date.now()}@exemplo.test`, ip = `ip-${Date.now()}`;
  for (let i = 0; i < 4; i++) { assert.equal(registrarFalha(e, ip), false); assert.equal(segundosBloqueado(e, ip), 0); }
  assert.equal(registrarFalha(e, ip), true); // a 5ª trava
  assert.ok(segundosBloqueado(e, ip) > 800);
  assert.ok(segundosBloqueado("outro@exemplo.test", `outro-${Date.now()}`) === 0);
  limparEmail(e);
  assert.ok(segundosBloqueado(e, ip) === 0);
});

test("Sessão: a impressão muda quando a senha muda", () => {
  assert.equal(impressaoDaSenha("hash-a"), impressaoDaSenha("hash-a"));
  assert.notEqual(impressaoDaSenha("hash-a"), impressaoDaSenha("hash-b"));
  assert.equal(impressaoDaSenha("x").length, 16);
});
