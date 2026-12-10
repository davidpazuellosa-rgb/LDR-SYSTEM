// Menu da V2: cada item tem o endereço na V2 e, enquanto a tela nova não fica pronta,
// a tela equivalente da V1 (a página "em construção" leva para lá).
export type ItemV2 = { slug: string; titulo: string; icone: IconeV2; v1: string; so?: "admin" | "operacao" };
export type GrupoV2 = { grupo: string; so?: "admin"; itens: ItemV2[] };
export type IconeV2 = "casa" | "equipe" | "banco" | "telefone" | "calendario" | "trofeu" | "alvo" | "grafico" | "mapa" | "olho" | "coracao" | "engrenagem" | "pincel";

export const NAV_V2: GrupoV2[] = [
  {
    grupo: "Trabalho",
    itens: [
      { slug: "", titulo: "Meu dia", icone: "casa", v1: "/dashboard", so: "operacao" },
      { slug: "painel", titulo: "Painel da equipe", icone: "equipe", v1: "/dashboard", so: "admin" },
      { slug: "bases", titulo: "Bases de Dados", icone: "banco", v1: "/bases" },
      { slug: "correcoes", titulo: "Correções", icone: "telefone", v1: "/correcoes" },
      { slug: "prazos", titulo: "Prazos", icone: "calendario", v1: "/agenda" },
      { slug: "ranking", titulo: "Ranking", icone: "trofeu", v1: "/ranking" },
      { slug: "minhas-metas", titulo: "Minhas metas", icone: "alvo", v1: "/minhas-metas", so: "operacao" },
      { slug: "rendimento", titulo: "Meu rendimento", icone: "grafico", v1: "/relatorio", so: "operacao" },
    ],
  },
  {
    grupo: "Gestão",
    so: "admin",
    itens: [
      { slug: "metas", titulo: "Metas", icone: "alvo", v1: "/usuarios" },
      { slug: "territorios", titulo: "Territórios", icone: "mapa", v1: "/usuarios" },
      { slug: "relatorios", titulo: "Relatórios", icone: "grafico", v1: "/relatorios" },
      { slug: "creditos", titulo: "Revisão de créditos", icone: "olho", v1: "/creditos" },
      { slug: "saude", titulo: "Saúde dos dados", icone: "coracao", v1: "/dashboard" },
    ],
  },
];

export function menuDo(admin: boolean): GrupoV2[] {
  return NAV_V2.filter((g) => !g.so || (g.so === "admin" && admin))
    .map((g) => ({ ...g, itens: g.itens.filter((i) => !i.so || (i.so === "admin" ? admin : !admin)) }))
    .filter((g) => g.itens.length > 0);
}

// Item do menu a partir do caminho (/v2, /v2/bases, /v2/bases/123 …).
export function itemDoCaminho(caminho: string, admin: boolean): { grupo: string; item: ItemV2 } | null {
  const slug = caminho.replace(/^.*?\/v2\/?/, "").split("/")[0] || "";
  for (const g of menuDo(admin)) {
    const item = g.itens.find((i) => i.slug === slug);
    if (item) return { grupo: g.grupo, item };
  }
  if (slug === "" && admin) return itemDoCaminho("/v2/painel", admin);
  if (slug === "aparencia") return { grupo: "Sua conta", item: { slug, titulo: "Aparência", icone: "pincel", v1: "/configuracoes" } };
  if (slug === "configuracoes") return { grupo: "Sua conta", item: { slug, titulo: "Configurações", icone: "engrenagem", v1: "/configuracoes" } };
  return null;
}
