// Preferências de tela da V2 (menu e faixa recolhidos) ficam num cookie, que o layout lê no
// servidor: a página já nasce do jeito que a pessoa deixou, sem piscar.
export function lembrar(nome: "v2_menu" | "v2_faixa" | "v2_modo", ligado: boolean) {
  document.cookie = `${nome}=${ligado ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
}
