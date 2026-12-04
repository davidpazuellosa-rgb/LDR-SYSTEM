import test from "node:test";
import assert from "node:assert/strict";
import { normalizar, trocarAtual, abrirNova, fechar, MAX_ABAS } from "../src/components/v2/abas";

const ini = { url: "/v2", titulo: "Meu dia" };
const a = (u: string) => ({ url: u, titulo: u });

test("abas: menu troca a atual, + abre nova, fechar volta para a vizinha", () => {
  let e = normalizar(null, ini);
  assert.deepEqual(e, { abas: [ini], atual: 0 });
  e = trocarAtual(e, a("/v2/bases"));
  e = abrirNova(e, a("/v2/correcoes"));
  e = abrirNova(e, a("/v2/prazos"));
  assert.deepEqual(e.abas.map((x) => x.url), ["/v2/bases", "/v2/correcoes", "/v2/prazos"]);
  assert.equal(e.atual, 2);
  e = fechar(e, 2, ini);
  assert.equal(e.abas[e.atual].url, "/v2/correcoes");
  e = fechar(e, 0, ini);
  assert.deepEqual([e.abas.map((x) => x.url), e.atual], [["/v2/correcoes"], 0]);
  e = fechar(e, 0, ini);
  assert.deepEqual(e, { abas: [ini], atual: 0 });
});

test("abas: guardado torto ou fora da V2 é ignorado; limite de abas", () => {
  assert.deepEqual(normalizar({ abas: [a("/dashboard"), a("/v2/bases")], atual: 9 }, ini), { abas: [a("/v2/bases")], atual: 0 });
  let e = normalizar(null, ini);
  for (let i = 0; i < MAX_ABAS + 3; i++) e = abrirNova(e, a(`/v2/x${i}`));
  assert.equal(e.abas.length, MAX_ABAS);
});
