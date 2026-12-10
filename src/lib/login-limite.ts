// Limite de tentativas de login (anti força bruta). Vive na memória do processo — o app roda em UM
// container — e expira sozinho. Conta falhas por e-mail (5) e por endereço de rede (20) numa janela
// de 15 minutos; passou do limite, o login responde "muitas tentativas" SEM gastar bcrypt nem banco.
const JANELA_MS = 15 * 60 * 1000;
const LIMITES = { email: 5, ip: 20 } as const;
type Reg = { n: number; ini: number };
const g = globalThis as unknown as { __ldrLoginLimite?: Map<string, Reg> };
const mapa: Map<string, Reg> = (g.__ldrLoginLimite ??= new Map());

const chaves = (email: string, ip: string) => [["email", `e:${email}`], ["ip", `i:${ip}`]] as const;

function vivo(k: string): Reg | null {
  const r = mapa.get(k);
  if (!r) return null;
  if (Date.now() - r.ini >= JANELA_MS) { mapa.delete(k); return null; }
  return r;
}

// Quantos segundos faltam para poder tentar de novo (0 = liberado).
export function segundosBloqueado(email: string, ip: string): number {
  let resto = 0;
  for (const [tipo, k] of chaves(email, ip)) {
    const r = vivo(k);
    if (r && r.n >= LIMITES[tipo]) resto = Math.max(resto, Math.ceil((r.ini + JANELA_MS - Date.now()) / 1000));
  }
  return resto;
}

// Registra uma falha. Devolve true quando ESTA falha acabou de travar o e-mail (para auditar uma vez só).
export function registrarFalha(email: string, ip: string): boolean {
  if (mapa.size > 5000) for (const k of [...mapa.keys()]) vivo(k);
  let travou = false;
  for (const [tipo, k] of chaves(email, ip)) {
    const r = vivo(k) ?? { n: 0, ini: Date.now() };
    r.n++;
    mapa.set(k, r);
    if (tipo === "email" && r.n === LIMITES.email) travou = true;
  }
  return travou;
}

export function limparEmail(email: string) { mapa.delete(`e:${email}`); }

// Endereço de quem chamou (o proxy da frente repõe o X-Forwarded-For; sem ele, "desconhecido").
export function ipDe(req: Request | undefined): string {
  const h = req?.headers;
  return (h?.get("x-forwarded-for")?.split(",")[0] || h?.get("x-real-ip") || "desconhecido").trim().slice(0, 64);
}
