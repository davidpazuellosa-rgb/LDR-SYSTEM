// Montagem do CSV da planilha (separada da rota para poder ser testada).
// As colunas vêm de resolveBaseColumns — nunca de uma lista escrita aqui.

import type { ResolvedCol } from "@/lib/base-columns";
import { STATUS_META } from "@/lib/status";
import { neutralizarFormula } from "@/lib/csv-seguro";

// Coluna extra que não existe na grade: na tela a situação do telefone é a
// cor/filtro da célula. Vai sempre no fim, depois das colunas de verdade.
export const SITUACAO_LABEL = "Situação";

export type ExportRow = {
  id: string;
  status: string;
} & Record<string, unknown>;

// Escapa um campo CSV. Aspas, quebra de linha, "," e ";" obrigam a citar.
export function csvCell(v: unknown) {
  const s = neutralizarFormula(v == null ? "" : String(v));
  return /["\r\n,;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildBaseCsv({
  cols,
  rows,
  customValues = {},
  comSituacao = true,
}: {
  cols: ResolvedCol[];
  rows: ExportRow[];
  customValues?: Record<string, Record<string, string>>;
  comSituacao?: boolean;
}): string {
  const linhas = tabelaDaBase({ cols, rows, customValues, comSituacao }).map((l) => l.map(csvCell).join(";"));
  // BOM para os acentos abrirem certo no Excel.
  return "\ufeff" + linhas.join("\r\n");
}

// A planilha como tabela (cabeçalho + linhas), na ordem e com os rótulos da tela. Usada pelo
// CSV e pelo backup no Drive, para os dois saírem iguais.
export function tabelaDaBase({ cols, rows, customValues = {}, comSituacao = true }: { cols: ResolvedCol[]; rows: ExportRow[]; customValues?: Record<string, Record<string, string>>; comSituacao?: boolean }): string[][] {
  const out = [[...cols.map((c) => c.label), ...(comSituacao ? [SITUACAO_LABEL] : [])]];
  for (const row of rows) {
    const custom = customValues[row.id] || {};
    const linha = cols.map((col) => { const v = col.kind === "custom" ? custom[col.key] : row[col.key]; return v == null ? "" : String(v); });
    if (comSituacao) linha.push(STATUS_META[row.status]?.label || row.status);
    out.push(linha);
  }
  return out;
}
