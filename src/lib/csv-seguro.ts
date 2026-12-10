// Proteção contra "injeção de fórmula" em CSV: uma célula que começa com = @ (ou + e - que não sejam um
// número ou telefone simples) vira fórmula quando o arquivo abre no Excel. Colocamos um apóstrofo na frente,
// que o Excel esconde e que mantém o texto como texto.
export function neutralizarFormula(s: string): string {
  if (!s) return s;
  if (/^[=@\t\r]/.test(s)) return `'${s}`;
  if (/^[+-]/.test(s) && !/^[+-]?[\d\s().,-]+$/.test(s)) return `'${s}`;
  return s;
}
