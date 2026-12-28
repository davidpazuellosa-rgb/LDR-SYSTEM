import test from "node:test";
import assert from "node:assert/strict";
import { paginaDe, paginasDoRodape, filtrar, classeCelula, lerColagem, formatoTelefone, linhaVazia, SEM_UF } from "../src/components/v2/planilha";

const L = (id: string, o: Record<string, string | null> = {}) => ({ id, cidade: null, estado: null, telefonePrefeitura: null, ...o });
const chaves = ["cidade", "estado", "telefonePrefeitura"];

test("planilha: página da linha (página nomeada vence o estado) e rodapé", () => {
  const linhas = [L("a", { estado: "Bahia", cidade: "Salvador" }), L("b", { estado: "BA" }), L("c", { cidade: "Sem estado" }), L("d"), L("e", { estado: "PI" })];
  const custom = { e: { __pagina__: "Capitais" } };
  assert.equal(paginaDe(linhas[0], custom), "BA");
  assert.equal(paginaDe(linhas[2], custom), SEM_UF);
  assert.equal(paginaDe(linhas[4], custom), "p:Capitais");
  const vazia = (l: { id: string }) => linhaVazia(l as never, custom);
  const r = paginasDoRodape(linhas, custom, ["SE"], ["Capitais"], vazia);
  assert.deepEqual(r.map((x) => [x.nome, x.n]), [["Todas", 2], ["BA", 1], ["SE", 0], ["Sem UF", 1], ["Capitais", 0]]); // linhas em branco não contam, como na V1
});

test("planilha: filtros de busca, só incompletas e escrita", () => {
  const linhas = [L("a", { cidade: "São João", telefonePrefeitura: "--" }), L("b", { cidade: "Natal", telefonePrefeitura: "(84) 3232-0000" })];
  const completa = (l: { [k: string]: string | null | undefined }) => !!l.telefonePrefeitura && l.telefonePrefeitura !== "--";
  const base = { pagina: "", q: "", inc: false, escrita: "todas" as const, chaves, completa };
  assert.deepEqual(filtrar(linhas, {}, { ...base, q: "sao joao" }).map((l) => l.id), ["a"]);
  assert.deepEqual(filtrar(linhas, {}, { ...base, inc: true }).map((l) => l.id), ["a"]);
  assert.deepEqual(filtrar(linhas, {}, { ...base, escrita: "traco" }).map((l) => l.id), ["a"]);
});

test("planilha: cor da célula, colagem e telefone", () => {
  assert.equal(classeCelula("--", true, false), "hif");
  assert.equal(classeCelula("Não possui", true, false), "nao");
  assert.equal(classeCelula("", true, false), "vaz");
  assert.equal(classeCelula("", false, false), "");
  assert.equal(classeCelula("joao pessoa", true, true), "gra");
  assert.equal(classeCelula("joao pessoa", true, false), "");
  assert.deepEqual(lerColagem("a\tb\r\nc\td\n"), [["a", "b"], ["c", "d"]]);
  assert.equal(formatoTelefone("86999887766"), "(86) 99988-7766");
  assert.equal(formatoTelefone("+55 74 3611-2233"), "(74) 3611-2233");
  assert.equal(formatoTelefone("123"), null);
});

test("planilha: mesclas só desenham quando juntas na ordem da tela", async () => {
  const { desenharMesclas } = await import("../src/components/v2/planilha");
  const m = [{ anchorId: "a", anchorKey: "x", rowIds: ["a", "b"], colKeys: ["x", "y"] }];
  const d = desenharMesclas(m, ["a", "b", "c"], ["x", "y", "z"]);
  assert.deepEqual(d.ancora.get("0:0"), { rs: 2, cs: 2 });
  assert.deepEqual([...d.coberta.keys()].sort(), ["0:1", "1:0", "1:1"]);
  assert.equal(desenharMesclas(m, ["a", "c", "b"], ["x", "y"]).ancora.size, 0); // separadas pela ordem
  assert.equal(desenharMesclas(m, ["a"], ["x", "y"]).ancora.size, 0); // uma linha fora da página
});

test("planilha aberta numa região não mostra linhas de outra", async () => {
  const { linhaDaRegiao, regiaoDoNomeDaBase } = await import("../src/lib/completude");
  const r = regiaoDoNomeDaBase("Secretaria X - Centro-Oeste");
  assert.equal(r, "Centro-Oeste");
  assert.deepEqual(["Centro-Oeste", "Norte", "", null].map((x) => linhaDaRegiao(x, r)), [true, false, true, true]);
  assert.equal(linhaDaRegiao("Norte", regiaoDoNomeDaBase("Planilha avulsa")), true);
  assert.equal(linhaDaRegiao("-", r), true); // lixo no campo Região não esconde a linha
  assert.equal(linhaDaRegiao("x@y.com", r), true);
});

test("colar: quebras de linha sobrando não apagam a célula de baixo", async () => {
  const { tsvParaMatriz } = await import("../src/lib/tsv");
  assert.deepEqual(tsvParaMatriz("(31) 3779-6305\n\n"), [["(31) 3779-6305"]]);
  assert.deepEqual(tsvParaMatriz("\r\n(31) 3779-6305\r\n\r\n"), [["(31) 3779-6305"]]);
  assert.deepEqual(tsvParaMatriz("a\tb\n\nc\td\n"), [["a", "b"], [""], ["c", "d"]]); // vazia no meio continua
  assert.deepEqual(tsvParaMatriz('"(31) 1111\n(31) 2222"\n'), [["(31) 1111\n(31) 2222"]]);
  assert.deepEqual(lerColagem("x\n\n"), [["x"]]);
});
