import test from "node:test";
import assert from "node:assert/strict";
import { aplicarTabela, filtrosAtivos, TODOS, type EstadoTabela } from "../src/components/v2/tabela";

type L = { nome: string; uf: string; feitas: number };
const linhas: L[] = [
  { nome: "Ana Beatriz", uf: "BA", feitas: 31 },
  { nome: "Álvaro", uf: "PE", feitas: 9 },
  { nome: "Carlos", uf: "BA", feitas: 24 },
  { nome: "Daniela", uf: "CE", feitas: 11 },
];
const cfg = {
  buscaEm: (l: L) => `${l.nome} ${l.uf}`,
  filtros: [{ chave: "uf", titulo: "UF", opcoes: [["BA", "Bahia"], ["PE", "Pernambuco"]] as [string, string][], valor: (l: L) => l.uf }],
  ordens: [
    { chave: "nome", titulo: "Nome", valor: (l: L) => l.nome },
    { chave: "feitas", titulo: "Feitas", valor: (l: L) => l.feitas },
  ],
};
const est = (e: Partial<EstadoTabela>): EstadoTabela => ({ q: "", filtros: {}, ordem: null, ...e });

test("busca ignora acento e caixa", () => {
  assert.deepEqual(aplicarTabela(linhas, est({ q: "alvaro" }), cfg).map((l) => l.nome), ["Álvaro"]);
  assert.deepEqual(aplicarTabela(linhas, est({ q: "ba" }), cfg).map((l) => l.nome), ["Ana Beatriz", "Carlos"]);
});

test("filtro por valor e 'Todos' não filtra", () => {
  assert.deepEqual(aplicarTabela(linhas, est({ filtros: { uf: "BA" } }), cfg).map((l) => l.nome), ["Ana Beatriz", "Carlos"]);
  assert.equal(aplicarTabela(linhas, est({ filtros: { uf: TODOS } }), cfg).length, 4);
  assert.equal(filtrosAtivos(est({ filtros: { uf: "BA", x: TODOS } })), 1);
});

test("ordem por texto em português e por número, nas duas direções", () => {
  assert.deepEqual(aplicarTabela(linhas, est({ ordem: { chave: "nome", dir: 1 } }), cfg).map((l) => l.nome), ["Álvaro", "Ana Beatriz", "Carlos", "Daniela"]);
  assert.deepEqual(aplicarTabela(linhas, est({ ordem: { chave: "feitas", dir: -1 } }), cfg).map((l) => l.feitas), [31, 24, 11, 9]);
});

test("busca, filtro e ordem juntos", () => {
  assert.deepEqual(
    aplicarTabela(linhas, est({ q: "a", filtros: { uf: "BA" }, ordem: { chave: "feitas", dir: 1 } }), cfg).map((l) => l.nome),
    ["Carlos", "Ana Beatriz"],
  );
});
