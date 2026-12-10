// Cache CURTO em memória (por processo) para não repetir, a cada navegação, consultas
// que quase nunca mudam de um clique pro outro (cargo do usuário, contadores da
// sidebar). Não é cache de verdade — cada valor expira sozinho em poucos segundos, e
// uma mudança real aparece quase na hora (ou na hora, se `invalidar` for chamado).
//
// MESMO LIMITE CONSCIENTE do realtime-hub (src/lib/realtime-hub.ts): vive na memória
// de UM processo Node — é o container do VPS. Em ambiente serverless (Vercel, várias
// instâncias) isso só reduziria hits dentro da mesma instância, sem quebrar nada (pior
// caso: cache miss, cai na consulta normal).
type Entry<T> = { value: T; expira: number; velhoAte: number };
const g = globalThis as unknown as { __ldrMiniCache?: Map<string, Entry<unknown>>; __ldrMiniVoo?: Map<string, Promise<unknown>> };
const cache: Map<string, Entry<unknown>> = (g.__ldrMiniCache ??= new Map());
const emVoo: Map<string, Promise<unknown>> = (g.__ldrMiniVoo ??= new Map());

// Uma consulta por chave de cada vez: se 10 pessoas pedem o mesmo dado ao mesmo tempo, roda uma só.
function buscar<T>(key: string, ttlMs: number, velhoMs: number, fn: () => Promise<T>): Promise<T> {
  const andando = emVoo.get(key);
  if (andando) return andando as Promise<T>;
  const p = fn().then((value) => {
    const agora = Date.now();
    cache.set(key, { value, expira: agora + ttlMs, velhoAte: agora + ttlMs + velhoMs });
    return value;
  }).finally(() => emVoo.delete(key));
  emVoo.set(key, p);
  return p;
}

// `velhoMs` (opcional): depois de vencido, ainda devolve o valor antigo NA HORA e atualiza por trás —
// o clique nunca espera a consulta pesada, só a primeira vez depois de ligar o sistema.
export async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>, velhoMs = 0): Promise<T> {
  const hit = cache.get(key) as Entry<T> | undefined;
  const agora = Date.now();
  if (hit && hit.expira > agora) return hit.value;
  if (hit && hit.velhoAte > agora) { buscar(key, ttlMs, velhoMs, fn).catch(() => {}); return hit.value; }
  return buscar(key, ttlMs, velhoMs, fn);
}

// Limpa uma chave (ou tudo, com prefixo vazio) — usado quando uma ação muda algo que
// o cache guarda (ex.: trocar o cargo de alguém), pra não esperar a expiração natural.
export function invalidarCache(prefix: string) {
  for (const k of cache.keys()) if (k.startsWith(prefix)) cache.delete(k);
}

// Para cálculos pesados (varrem todas as linhas): depois de vencer, continua servindo o valor antigo
// por até `velhoMs` enquanto atualiza por trás.
export const cachedSWR = <T>(key: string, ttlMs: number, velhoMs: number, fn: () => Promise<T>) => cached(key, ttlMs, fn, velhoMs);
