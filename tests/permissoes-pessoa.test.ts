import test from "node:test";
import assert from "node:assert/strict";
import { decidir } from "../src/lib/permissoes-pessoa";

test("permissões por pessoa: cargo é a base, a exceção vence, admin pode tudo", () => {
  assert.equal(decidir("ldr", "data.export", undefined), false); // cargo não dá
  assert.equal(decidir("ldr", "data.export", true), true); // admin ligou
  assert.equal(decidir("ldr", "corrections.write", undefined), true); // cargo dá
  assert.equal(decidir("ldr", "corrections.write", false), false); // admin desligou
  assert.equal(decidir("admin", "contacts.delete", false), true);
  assert.equal(decidir("desativado", "corrections.write", true), false);
});
