import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createVerify } from "node:crypto";
import { nomeDeAba, assertivaJwt } from "../src/lib/drive-backup";

test("backup: nome de aba do Excel (31 letras, sem caracteres proibidos, sem repetir)", () => {
  const u = new Set<string>();
  assert.equal(nomeDeAba("Câmara Municipal - Nordeste / BA", u), "Câmara Municipal - Nordeste BA");
  assert.equal(nomeDeAba("Câmara Municipal - Nordeste / BA", u), "Câmara Municipal - Nordeste (2)");
  assert.equal(nomeDeAba("x".repeat(40), u).length, 31);
});

test("backup: assertiva JWT assinada com a chave da conta de serviço", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwt = assertivaJwt({ client_email: "backup@projeto.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString() }, 1700000000);
  const [cab, corpo, ass] = jwt.split(".");
  const claims = JSON.parse(Buffer.from(corpo, "base64url").toString());
  assert.equal(claims.iss, "backup@projeto.iam.gserviceaccount.com");
  assert.equal(claims.exp - claims.iat, 3600);
  assert.ok(createVerify("RSA-SHA256").update(`${cab}.${corpo}`).verify(publicKey, Buffer.from(ass, "base64url")));
});
