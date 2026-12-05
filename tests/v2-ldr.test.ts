import test from "node:test";
import assert from "node:assert/strict";
import { serie, metaDiaria, sequencia, melhorFaixa, diasFortes, tempoPorLinha, fatiaDoTopo, chaveDia, minSeg } from "../src/lib/v2-ldr-calc";

const d = (s: string) => new Date(s);

test("ldr: série por dia e meta diária", () => {
  assert.deepEqual(serie([d("2026-12-01T10:00"), d("2026-12-01T15:00"), d("2026-12-03T09:00")], d("2026-12-01T00:00"), 3), [2, 0, 1]);
  assert.equal(metaDiaria([{ tipo: "preenchimento", prazo: "semanal", alvo: 150 }, { tipo: "preenchimento", prazo: "diaria", alvo: 10 }, { tipo: "correcao", prazo: "semanal", alvo: 50 }]), 40);
});

test("ldr: sequência de dias úteis (fim de semana não quebra; hoje vazio não zera)", () => {
  const dias = new Set(["2026-11-27", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"].map((x) => chaveDia(d(`${x}T12:00`))));
  const r = sequencia(dias, d("2026-12-04T09:00"), 30); // sexta sem linha ainda
  assert.equal(r.atual, 5);
  assert.equal(r.recorde, 5);
});

test("ldr: melhor faixa, dias fortes, tempo por linha e fatia", () => {
  const ds = [9, 9, 10, 10, 10, 14, 15, 16, 9, 10].map((h, i) => d(`2026-12-0${(i % 3) + 1}T${String(h).padStart(2, "0")}:00`));
  assert.deepEqual(melhorFaixa(ds), { de: 9, ate: 11, pct: 70 });
  const porDia = [["2026-11-30", 10], ["2026-12-01", 20], ["2026-12-02", 10], ["2026-12-04", 4]].map(([x, n]) => ({ data: d(`${x}T12:00`), n: n as number }));
  assert.deepEqual(diasFortes(porDia)?.melhor.dia, "terça");
  const seguidas = Array.from({ length: 8 }, (_, i) => d(`2026-12-01T10:${String(i * 6).padStart(2, "0")}`));
  assert.equal(tempoPorLinha(seguidas), 6);
  assert.equal(minSeg(6.5), "6 min 30");
  assert.equal(fatiaDoTopo(30, [50, 40, 30, 20, 10]), 60);
});

test("ldr: fração do dia e ritmo", async () => {
  const { fracaoDoDia, ritmo, corPct } = await import("../src/lib/v2-ldr-calc");
  assert.equal(fracaoDoDia(new Date("2026-12-04T13:00")), 0.5);
  assert.equal(fracaoDoDia(new Date("2026-12-04T06:00")), 0.05);
  assert.equal(ritmo(15, 30, 0.5), "ok");
  assert.equal(ritmo(10, 30, 0.5), "atencao");
  assert.equal(ritmo(2, 30, 0.5), "atrasada");
  assert.equal(ritmo(2, 0, 0.5), "semmeta");
  assert.equal(corPct(85), "#00a651");
});
