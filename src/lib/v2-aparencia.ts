// Aparência por pessoa na V2 — parte que roda no navegador e no servidor (sem banco).
export const ACENTOS: Record<string, string | null> = {
  sasi: null, azul: "#2563eb", roxo: "#7c3aed", teal: "#0f766e", vinho: "#9f1239", laranja: "#c2410c", grafite: "#334155",
};
export const CORES_INICIAIS = ["#0d2149", "#2563eb", "#7c3aed", "#0f766e", "#9f1239", "#c2410c", "#334155", "#0ea5e9"];
export type Preferencias = {
  acento: string; texto: "p" | "m" | "g"; densidade: "compacta" | "padrao" | "confortavel";
  corIniciais: string | null; foto: string | null; fotoZoom: number; fotoX: number; fotoY: number;
};
export const PADRAO: Preferencias = { acento: "sasi", texto: "m", densidade: "padrao", corIniciais: null, foto: null, fotoZoom: 120, fotoX: 50, fotoY: 50 };

// Aceita só valores conhecidos; o resto cai no padrão (a tela nunca quebra por um valor torto).
export function limpar(p: Partial<Record<keyof Preferencias, unknown>>): Partial<Preferencias> {
  const out: Partial<Preferencias> = {};
  if (typeof p.acento === "string" && p.acento in ACENTOS) out.acento = p.acento;
  if (p.texto === "p" || p.texto === "m" || p.texto === "g") out.texto = p.texto;
  if (p.densidade === "compacta" || p.densidade === "padrao" || p.densidade === "confortavel") out.densidade = p.densidade;
  if (p.corIniciais === null || (typeof p.corIniciais === "string" && CORES_INICIAIS.includes(p.corIniciais))) out.corIniciais = p.corIniciais as string | null;
  const num = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v))) : undefined);
  const z = num(p.fotoZoom, 100, 300), x = num(p.fotoX, 0, 100), y = num(p.fotoY, 0, 100);
  if (z !== undefined) out.fotoZoom = z;
  if (x !== undefined) out.fotoX = x;
  if (y !== undefined) out.fotoY = y;
  return out;
}

