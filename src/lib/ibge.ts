// Planilhas que já nascem com estados ou cidades (sugestão da Cecília, 11/11/2026).
// A lista de municípios é a OFICIAL do IBGE, guardada no sistema (src/data/municipios-ibge.json):
// não depende de internet na hora de criar a planilha, e o código IBGE já vem junto.
import municipios from "@/data/municipios-ibge.json";
import { regiaoDaUf, UFS_BRASIL } from "@/lib/uf";
import { CONTACT_FIELDS } from "@/lib/contact-fields";
import { HIDDEN_KEY } from "@/lib/base-columns";
import { REGIOES_BRASIL } from "@/lib/completude";

export type Partida = "branco" | "estadual" | "municipal";

export const NOME_DO_ESTADO: Record<string, string> = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal",
  ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais",
  PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte",
  RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins",
};

export type LinhaPrePronta = { cidade: string; estado: string; regiao: string; codigoIbge: string | null };

// Seleção: regiões e/ou estados (união). Sem nada = vazio (quem chama exige escolha).
export function ufsDaSelecao(regioes: string[], ufs: string[]): string[] {
  const set = new Set<string>();
  for (const r of regioes) for (const u of UFS_BRASIL) if (regiaoDaUf(u) === r) set.add(u);
  for (const u of ufs) if (UFS_BRASIL.includes(u)) set.add(u);
  return UFS_BRASIL.filter((u) => set.has(u));
}

export function linhasMunicipais(ufs: string[]): LinhaPrePronta[] {
  const alvo = new Set(ufs);
  return (municipios as [string, string, string][])
    .filter(([, , uf]) => alvo.has(uf))
    .map(([ibge, nome, uf]) => ({ cidade: nome, estado: uf, regiao: regiaoDaUf(uf), codigoIbge: ibge }));
}

// Estadual: cada estado é uma linha — sigla em "estado" e o nome por extenso em "cidade"
// (a coluna é renomeada para "Nome do estado" nas planilhas estaduais).
export function linhasEstaduais(ufs: string[]): LinhaPrePronta[] {
  return ufs.map((uf) => ({ cidade: NOME_DO_ESTADO[uf], estado: uf, regiao: regiaoDaUf(uf), codigoIbge: null }));
}

// Colunas visíveis nas planilhas pré-prontas: as da régua de preenchimento + região e código IBGE.
// As outras ficam ocultas (reversível, como qualquer coluna oculta).
const VISIVEIS = new Set(["cidade", "estado", "regiao", "codigoIbge", "telefonePrefeitura", "emailInstitucional", "nomePrefeito", "whatsapp", "siteOficial"]);
export function headersPrePronta(partida: Exclude<Partida, "branco">): Record<string, unknown> {
  const ocultas = CONTACT_FIELDS.map((f) => f.key).filter((k) => !VISIVEIS.has(k));
  return { [HIDDEN_KEY]: ocultas, ...(partida === "estadual" ? { cidade: "Nome do estado" } : {}) };
}

export { REGIOES_BRASIL };
