// Territórios (V2, admin): quem tem meta de preenchimento em cada estado, com cidades e % preenchido.
// O território sai das metas (planilha + estado); "toda a planilha" vale todos os estados dela.
import { prisma } from "@/lib/prisma";
import { ensureMetasV2, apagarMetaV2 } from "@/lib/v2-metas";
import { OPERATOR_ROLES } from "@/lib/permissions";
import { REQUIRED_FIELDS } from "@/lib/completude";
import { valorConta } from "@/lib/valor-conta";
import { ufSiglaEstrita } from "@/lib/uf";
import { ESTADO_TODOS } from "@/lib/meta-progress";
import { cachedSWR, invalidarCache } from "@/lib/mini-cache";

// Linhas e completas por planilha e estado (cache de 2 minutos).
function porBaseEUf() {
  return cachedSWR("v2:terr-base-uf", 120000, 900000, async () => {
    const linhas = await prisma.contact.findMany({ where: { deletedAt: null, cidade: { not: null } }, select: Object.fromEntries(["baseId", ...REQUIRED_FIELDS].map((k) => [k, true])) as Record<string, true> }) as unknown as Record<string, string | null>[];
    const m = new Map<string, { linhas: number; completas: number }>();
    for (const l of linhas) {
      const uf = ufSiglaEstrita(l.estado);
      if (!uf || !valorConta(l.cidade)) continue;
      const k = `${l.baseId}|${uf}`, x = m.get(k) || { linhas: 0, completas: 0 };
      x.linhas++;
      if (REQUIRED_FIELDS.every((f) => valorConta(l[f]))) x.completas++;
      m.set(k, x);
    }
    return m;
  });
}

type MetaT = { id: string; userId: string; baseId: string | null; estado: string | null; grupoId: string | null };
export async function dadosTerritorios() {
  await ensureMetasV2();
  const [ops, metas, stats, grupos] = await Promise.all([
    prisma.user.findMany({ where: { role: { in: OPERATOR_ROLES } }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } }),
    prisma.$queryRaw<MetaT[]>`SELECT "id","userId","baseId","estado","grupoId" FROM "Meta" WHERE "tipo" = 'preenchimento' AND "baseId" IS NOT NULL`,
    porBaseEUf(),
    prisma.$queryRaw<{ id: string; para: string; pessoas: string }[]>`SELECT "id","para","pessoas" FROM "MetaV2"`,
  ]);
  const grupoDe = new Map(grupos.map((g) => [g.id, g]));
  const ufsDaBase = (baseId: string) => [...stats.keys()].filter((k) => k.startsWith(`${baseId}|`)).map((k) => k.split("|")[1]);
  const pessoas = ops.map((o) => {
    const minhas = metas.filter((m) => m.userId === o.id);
    const pares = new Set<string>(); // "base|UF"
    const removiveis = new Map<string, string[]>(); // UF → ids de meta que dá para apagar (só desta pessoa)
    for (const m of minhas) {
      const ufs = m.estado && m.estado !== ESTADO_TODOS ? [m.estado] : ufsDaBase(m.baseId!);
      ufs.forEach((u) => pares.add(`${m.baseId}|${u}`));
      const g = m.grupoId ? grupoDe.get(m.grupoId) : null;
      const sozinha = !m.grupoId || (g && g.para === "marcadas" && JSON.parse(g.pessoas || "[]").length === 1);
      if (sozinha && m.estado && m.estado !== ESTADO_TODOS) removiveis.set(m.estado, [...(removiveis.get(m.estado) || []), m.grupoId ? m.grupoId : `v1:${m.id}`]);
    }
    let linhas = 0, completas = 0;
    for (const p of pares) { const s = stats.get(p); if (s) { linhas += s.linhas; completas += s.completas; } }
    const ufs = [...new Set([...pares].map((p) => p.split("|")[1]))].sort();
    return { id: o.id, nome: o.name || o.email, ufs, cidades: linhas, pct: linhas ? Math.round((completas / linhas) * 100) : -1, removiveis: Object.fromEntries(removiveis) };
  });
  return { pessoas };
}

// Tira o estado da pessoa: apaga as metas dela naquele estado que são só dela.
export async function tirarEstado(ids: string[]) {
  for (const id of ids) await apagarMetaV2(id);
  invalidarCache("v2:terr");
}
