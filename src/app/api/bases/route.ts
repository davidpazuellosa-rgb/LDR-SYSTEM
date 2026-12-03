import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/guard";
import { isAdmin } from "@/lib/permissions";
import { atorDaSessao, registrarAuditoria } from "@/lib/auditoria-geral";
import { headersPrePronta, linhasEstaduais, linhasMunicipais, ufsDaSelecao, type Partida } from "@/lib/ibge";
import { headersPlanilhaNova } from "@/lib/base-columns";
import { regiaoCanonica } from "@/lib/completude";
import type { Prisma } from "@prisma/client";

export async function POST(req: Request) {
  const { session, deny } = await requireUser();
  if (deny) return deny;

  const body = await req.json();
  const name = String(body?.name || "").trim();
  if (!name) return NextResponse.json({ error: "Nome obrigatório" }, { status: 400 });

  // Planilha de região ("{Órgão} - {Região}") já existente: devolve a que existe em vez de
  // criar um duplicado (foi assim que duas "Defensoria Pública - Norte" apareceram, cada
  // pessoa vendo uma planilha diferente).
  const parte = name.split(" - ")[1];
  const avulsa = body?.avulsa === true;
  // Planilha avulsa: fica dentro do órgão, sem região. Não pode ter nome de região (viraria a
  // planilha daquela região) e repetir o nome devolve a que já existe.
  if (avulsa) {
    if (!parte || !parte.trim()) return NextResponse.json({ error: "Informe o nome da planilha." }, { status: 400 });
    if (regiaoCanonica(parte)) return NextResponse.json({ error: "Esse nome é de uma região. Use \"Nova região\" ou escolha outro nome." }, { status: 400 });
    const existente = await prisma.base.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, orderBy: { createdAt: "asc" } });
    if (existente) return NextResponse.json(existente);
  } else if (parte && regiaoCanonica(parte)) {
    const existente = await prisma.base.findFirst({
      where: { name: { equals: name, mode: "insensitive" } },
      orderBy: { createdAt: "asc" },
    });
    if (existente) return NextResponse.json(existente);
  }

  // Ponto de partida: em branco (padrão), Estadual (27 estados) ou Municipal (cidades do IBGE).
  // Só administrador cria planilha com linhas prontas.
  const partida: Partida = body?.partida === "estadual" || body?.partida === "municipal" ? body.partida : "branco";
  let linhas: ReturnType<typeof linhasMunicipais> = [];
  if (partida !== "branco") {
    if (!isAdmin(session?.user?.role)) return NextResponse.json({ error: "Só administrador cria planilha com estados ou cidades prontos." }, { status: 403 });
    const regioes = Array.isArray(body?.regioes) ? body.regioes.map(String) : [];
    const ufs = Array.isArray(body?.ufs) ? body.ufs.map(String) : [];
    // Estadual sem escolha = os 27 estados.
    const alvo = ufsDaSelecao(regioes, ufs.map((u: string) => u.toUpperCase()));
    const usar = partida === "estadual" && alvo.length === 0 ? ufsDaSelecao(["Norte", "Nordeste", "Centro-Oeste", "Sudeste", "Sul"], []) : alvo;
    if (usar.length === 0) return NextResponse.json({ error: "Escolha ao menos uma região ou estado." }, { status: 400 });
    linhas = partida === "estadual" ? linhasEstaduais(usar) : linhasMunicipais(usar);
  }

  const base = await prisma.base.create({
    data: {
      name,
      description: body?.description ? String(body.description) : null,
      source: "manual",
      // Planilha nova nasce SEM colunas: só aparecem ao importar ou criar à mão.
      headers: (partida !== "branco"
        ? { ...headersPrePronta(partida), ...(avulsa ? { __avulsa__: true } : {}) }
        : avulsa ? { ...headersPlanilhaNova(), __avulsa__: true } : headersPlanilhaNova()) as Prisma.InputJsonValue,
    },
  });
  if (linhas.length > 0) {
    const criadoPor = session?.user?.id ?? null;
    await prisma.contact.createMany({
      data: linhas.map((l, i) => ({ baseId: base.id, cidade: l.cidade, estado: l.estado, regiao: l.regiao, codigoIbge: l.codigoIbge, createdById: criadoPor, ordem: i + 1 })),
    });
    await registrarAuditoria({ ...atorDaSessao(session), acao: "importacao", alvoTipo: "planilha", alvoId: base.id, alvoNome: base.name, detalhes: { origem: `${partida} (lista oficial do IBGE)`, linhas: linhas.length } }, req);
  }
  return NextResponse.json({ ...base, linhasCriadas: linhas.length });
}
