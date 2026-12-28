// Copiar/colar da planilha no formato do Excel/Sheets (TSV): células com quebra de linha,
// tabulação ou aspas vão entre aspas ("a\nb"), com aspas internas dobradas. Sem isso, uma
// célula com duas linhas (ex.: dois telefones) vira DUAS linhas ao colar e o segundo valor
// cai na linha de baixo.

export function celulaParaTSV(valor: string): string {
  return /[\t\n\r"]/.test(valor) ? `"${valor.replace(/"/g, '""')}"` : valor;
}

export function matrizParaTSV(linhas: string[][]): string {
  return linhas.map((l) => l.map(celulaParaTSV).join("\t")).join("\n");
}

// Lê o texto da área de transferência respeitando aspas. Se as aspas ficarem abertas
// (texto que só parece ter aspas), cai no jeito simples: uma linha por quebra de linha.
export function tsvParaMatriz(texto: string): string[][] {
  const t = texto.replace(/\r\n?/g, "\n");
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = "";
  let aspas = false;
  let inicioCampo = true;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (aspas) {
      if (ch === '"') {
        if (t[i + 1] === '"') { campo += '"'; i++; } else aspas = false;
      } else campo += ch;
      continue;
    }
    if (ch === '"' && inicioCampo) { aspas = true; inicioCampo = false; continue; }
    if (ch === "\t") { linha.push(campo); campo = ""; inicioCampo = true; continue; }
    if (ch === "\n") { linha.push(campo); linhas.push(linha); linha = []; campo = ""; inicioCampo = true; continue; }
    campo += ch;
    inicioCampo = false;
  }
  if (aspas) return semVazias(simples(t));
  linha.push(campo);
  linhas.push(linha);
  return semVazias(linhas);
}

function simples(t: string): string[][] {
  return t.split("\n").map((x) => x.split("\t"));
}

// Linhas TOTALMENTE vazias no começo e no fim do texto copiado não são dado: vêm de quebras de
// linha que sobram ao copiar de um site ou de outra planilha. Antes, "(31) 3779-6305" + duas
// quebras virava DUAS linhas e a segunda, vazia, apagava a célula de baixo. Linha vazia NO MEIO
// de um bloco continua valendo (é parte do que a pessoa copiou).
function semVazias(linhas: string[][]): string[][] {
  const vazia = (l: string[]) => l.every((c) => !c.trim());
  let a = 0, b = linhas.length;
  while (a < b && vazia(linhas[a])) a++;
  while (b > a && vazia(linhas[b - 1])) b--;
  const r = linhas.slice(a, b);
  return r.length ? r : [[""]];
}
