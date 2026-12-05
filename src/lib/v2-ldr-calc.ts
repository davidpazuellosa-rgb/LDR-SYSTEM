// Contas puras das telas do LDR na V2 (Ranking, Minhas metas, Meu rendimento). Sem banco.

const p2 = (n: number) => String(n).padStart(2, "0");
export const chaveDia = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const DIAS_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

// Contagem por dia a partir de `inicio` (meia-noite local), `dias` posições.
export function serie(datas: Date[], inicio: Date, dias: number): number[] {
  const pos = new Map<string, number>();
  const out = new Array(dias).fill(0);
  for (let i = 0; i < dias; i++) { const d = new Date(inicio); d.setDate(d.getDate() + i); pos.set(chaveDia(d), i); }
  for (const d of datas) { const i = pos.get(chaveDia(d)); if (i !== undefined) out[i]++; }
  return out;
}

// Meta diária de linhas a partir das metas de preenchimento: diária inteira, semanal ÷ 5, mensal ÷ 22.
export function metaDiaria(metas: { tipo: string; prazo: string; alvo: number }[]): number {
  let t = 0;
  for (const m of metas) {
    if (m.tipo !== "preenchimento" || m.alvo <= 0) continue;
    t += m.prazo === "diaria" ? m.alvo : m.prazo === "mensal" ? m.alvo / 22 : m.alvo / 5;
  }
  return Math.round(t);
}

// Sequência de dias úteis com pelo menos uma linha concluída (sábado e domingo não quebram).
// "atual" conta até hoje (ou até ontem, se hoje ainda não teve linha).
export function sequencia(dias: Set<string>, hoje: Date, janela = 365): { atual: number; recorde: number } {
  const lista: boolean[] = []; // do mais antigo para hoje, só dias úteis
  for (let i = janela; i >= 0; i--) {
    const d = new Date(hoje); d.setDate(d.getDate() - i);
    if (d.getDay() === 0 || d.getDay() === 6) continue;
    lista.push(dias.has(chaveDia(d)));
  }
  let recorde = 0, corrida = 0;
  for (const ok of lista) { corrida = ok ? corrida + 1 : 0; recorde = Math.max(recorde, corrida); }
  let atual = 0, i = lista.length - 1;
  if (i >= 0 && !lista[i]) i--; // hoje ainda sem linha não zera
  for (; i >= 0 && lista[i]; i--) atual++;
  return { atual, recorde };
}

// Faixa de 2 horas com mais linhas (precisa de 10+ linhas para dizer algo).
export function melhorFaixa(datas: Date[]): { de: number; ate: number; pct: number } | null {
  if (datas.length < 10) return null;
  const h = new Array(24).fill(0);
  for (const d of datas) h[d.getHours()]++;
  let melhor = 0;
  for (let i = 1; i < 23; i++) if (h[i] + h[i + 1] > h[melhor] + h[melhor + 1]) melhor = i;
  return { de: melhor, ate: melhor + 2, pct: Math.round(((h[melhor] + h[melhor + 1]) / datas.length) * 100) };
}

// Dia útil em que a pessoa rende mais e menos, em % sobre a média dos dias úteis com produção.
export function diasFortes(porDia: { data: Date; n: number }[]): { melhor: { dia: string; pct: number }; pior: { dia: string; pct: number } } | null {
  const soma = new Array(7).fill(0), qtd = new Array(7).fill(0);
  for (const x of porDia) { const w = x.data.getDay(); if (w === 0 || w === 6) continue; soma[w] += x.n; qtd[w]++; }
  const medias = [1, 2, 3, 4, 5].filter((w) => qtd[w] > 0).map((w) => ({ w, m: soma[w] / qtd[w] }));
  if (medias.length < 3) return null;
  const geral = medias.reduce((a, b) => a + b.m, 0) / medias.length;
  if (geral <= 0) return null;
  const ord = [...medias].sort((a, b) => b.m - a.m);
  const pct = (m: number) => Math.round(((m - geral) / geral) * 100);
  return { melhor: { dia: DIAS_SEMANA[ord[0].w], pct: pct(ord[0].m) }, pior: { dia: DIAS_SEMANA[ord[ord.length - 1].w], pct: pct(ord[ord.length - 1].m) } };
}

// Tempo típico por linha: mediana dos intervalos entre linhas seguidas do mesmo dia (até 30 min).
export function tempoPorLinha(datas: Date[]): number | null {
  const ord = [...datas].sort((a, b) => a.getTime() - b.getTime());
  const gaps: number[] = [];
  for (let i = 1; i < ord.length; i++) {
    const g = (ord[i].getTime() - ord[i - 1].getTime()) / 60000;
    if (chaveDia(ord[i]) === chaveDia(ord[i - 1]) && g > 0 && g <= 30) gaps.push(g);
  }
  if (gaps.length < 5) return null;
  gaps.sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)];
}
export const minSeg = (min: number | null) => (min === null ? "—" : `${Math.floor(min)} min ${p2(Math.round((min % 1) * 60))}`);

// Em que fatia da equipe a pessoa está (ex.: 40 = entre os 40% que mais produzem).
export function fatiaDoTopo(meu: number, todos: number[]): number {
  if (todos.length === 0) return 100;
  const acima = todos.filter((x) => x > meu).length;
  return Math.max(10, Math.min(100, Math.ceil(((acima + 1) / todos.length) * 10) * 10));
}

// Quanto do dia de trabalho (8h às 18h) já passou: base da projeção do dia.
export function fracaoDoDia(agora: Date): number {
  const h = agora.getHours() + agora.getMinutes() / 60;
  return Math.max(0.05, Math.min(1, (h - 8) / 10));
}
// Ritmo de hoje contra a meta diária, levando em conta a hora.
export function ritmo(hoje: number, meta: number, fracao: number): "ok" | "atencao" | "atrasada" | "semmeta" {
  if (meta <= 0) return "semmeta";
  const esperado = meta * fracao;
  return hoje >= esperado ? "ok" : hoje >= esperado * 0.6 ? "atencao" : "atrasada";
}
// Cor do mapa do progresso (% de linhas completas no estado), como na maquete.
export const corPct = (p: number) => (p >= 80 ? "#00a651" : p >= 55 ? "#7bc96f" : p >= 30 ? "#f2c14e" : p >= 10 ? "#f08a4b" : "#d6dbe4");
// Posição de cada UF no mapa em blocos (coluna, linha).
export const UF_GRADE: Record<string, [number, number]> = { RR: [3, 0], AP: [5, 0], AM: [2, 1], PA: [4, 1], MA: [5, 1], CE: [6, 1], RN: [7, 1], AC: [1, 2], RO: [2, 2], MT: [3, 2], TO: [4, 2], PI: [5, 2], PE: [6, 2], PB: [7, 2], DF: [3, 3], GO: [4, 3], BA: [5, 3], AL: [6, 3], SE: [7, 3], MS: [3, 4], MG: [4, 4], ES: [5, 4], SP: [4, 5], RJ: [5, 5], PR: [4, 6], SC: [4, 7], RS: [4, 8] };
