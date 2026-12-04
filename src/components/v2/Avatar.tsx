import { apiPath } from "@/lib/path";

// Avatar redondo da V2: a foto da pessoa (com o zoom e a posição que ela escolheu) ou as iniciais na cor dela.
export type DadosAvatar = { userId: string; nome: string; foto?: string | null; fotoZoom?: number; fotoX?: number; fotoY?: number; corIniciais?: string | null };

export function iniciais(nome: string) {
  const p = nome.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] || "?") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}

export default function Avatar({ a, tamanho = 36, className = "" }: { a: DadosAvatar; tamanho?: number; className?: string }) {
  const base = `grid shrink-0 place-items-center overflow-hidden rounded-full font-bold ${className}`;
  if (a.foto) {
    return (
      <span
        role="img"
        aria-label={`Foto de ${a.nome}`}
        className={base}
        style={{
          width: tamanho,
          height: tamanho,
          backgroundImage: `url("${apiPath(`/api/v2/foto/${a.userId}`)}?v=${encodeURIComponent(a.foto)}")`,
          backgroundSize: `${a.fotoZoom ?? 120}%`,
          backgroundPosition: `${a.fotoX ?? 50}% ${a.fotoY ?? 50}%`,
          backgroundRepeat: "no-repeat",
          backgroundColor: "var(--v2-hover)",
        }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={base}
      style={{ width: tamanho, height: tamanho, fontSize: Math.round(tamanho * 0.36), background: a.corIniciais || "var(--v2-pri)", color: "#fff" }}
    >
      {iniciais(a.nome)}
    </span>
  );
}
