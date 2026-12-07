import Link from "next/link";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { currentRole } from "@/lib/current-role";
import { isAdmin, ROLE_LABELS } from "@/lib/permissions";
import { ensureAuditoriaGeral } from "@/lib/auditoria-geral";
import { listarLixeira, DIAS_NA_LIXEIRA } from "@/lib/lixeira";
import { lerPreferencias } from "@/lib/v2-preferencias";
import { tipoOrgao, regiaoDoNomeDaBase } from "@/lib/completude";
import AparenciaV2 from "@/components/v2/AparenciaV2";
import UsuariosV2 from "@/components/v2/UsuariosV2";
import LixeiraV2, { type ItemLx } from "@/components/v2/LixeiraV2";
import VerificarAuditoria from "@/components/v2/VerificarAuditoria";
import BackupDriveV2 from "@/components/v2/BackupDriveV2";
import IntegracoesEmpresaV2 from "@/components/v2/IntegracoesEmpresaV2";
import McpV2 from "@/components/v2/McpV2";
import { Painel } from "@/components/v2/painel";

export const dynamic = "force-dynamic";

const CATS: [string, string, (a: string) => boolean][] = [
  ["todas", "Todas", () => true],
  ["entradas", "Entradas", (a) => a.startsWith("login") || a === "logout" || a.startsWith("senha")],
  ["usuarios", "Usuários", (a) => a.startsWith("usuario") || a.startsWith("convite")],
  ["exportacoes", "Exportações", (a) => a.includes("export") || a === "backup.gerado"],
  ["exclusoes", "Exclusões", (a) => a.startsWith("exclusao") || a === "restauracao"],
  ["integracoes", "Integrações", (a) => a.startsWith("integracao")],
];
const FRASE: Record<string, string> = {
  "login.ok": "entrou no sistema", "login.falha": "teve o login recusado", logout: "saiu do sistema", "senha.definida": "definiu a senha", "senha.recuperada": "trocou a senha pela recuperação", "senha.recuperacao_pedida": "pediu recuperação de senha",
  "usuario.criado": "convidou", "usuario.nome": "mudou o nome de", "usuario.cargo": "mudou o cargo de", "usuario.convite_reenviado": "reenviou o convite de", "usuario.desativado": "desativou", "usuario.reativado": "reativou", "usuario.proprietario": "mudou o proprietário de", "usuario.permissao": "mudou uma permissão de",
  "usuario.v2_ligada": "liberou a V2 para", "usuario.v2_desligada": "desligou a V2 de", "metas.areas": "mudou as metas por área", "prazo.criado": "criou o prazo", "prazo.concluido": "concluiu o prazo", "prazo.reaberto": "reabriu o prazo", "prazo.apagado": "apagou o prazo",
  "meta.criada": "criou a meta", "meta.editada": "editou a meta", "meta.apagada": "apagou a meta", "credito.caso": "decidiu um caso de crédito de", "dados.correcao_massa": "corrigiu em massa",
  exportacao: "exportou", importacao: "importou dados em", "exclusao.contato": "apagou a linha", "exclusao.planilha": "apagou a planilha", "exclusao.orgao": "apagou o órgão", "exclusao.definitiva": "excluiu de vez", restauracao: "restaurou",
  "integracao.hubspot": "sincronizou o HubSpot", "integracao.aluno_a_bordo": "sincronizou o Aluno a Bordo", "convite.link_gerado": "gerou o convite de", "backup.gerado": "gerou um backup", "sistema.auditoria_verificada": "verificou a auditoria", "sistema.auditoria_compactada": "compactou a auditoria", "auditoria.consulta": "consultou a auditoria", "auditoria.exportacao": "exportou a auditoria",
};
const COR = (a: string) => (a === "login.falha" || a.startsWith("exclusao") || a === "usuario.desativado" ? "bg-[var(--v2-vermelho)]" : a.includes("export") || a.startsWith("integracao") || a.endsWith("criado") || a.endsWith("criada") ? "bg-[var(--v2-verde)]" : "bg-[var(--v2-fraco)]");

// Configurações (V2), como na maquete: abas em pílulas. Admin vê tudo; LDR vê conexões, aparência e conta.
export default async function ConfiguracoesPagina({ searchParams }: { searchParams: Promise<{ aba?: string; cat?: string; sub?: string }> }) {
  const sp = await searchParams;
  const session = await auth();
  const papel = (await currentRole(session)) || "ldr";
  const admin = isAdmin(papel);
  const me = { id: (session?.user as { id?: string } | undefined)?.id || "", nome: session?.user?.name || "", email: session?.user?.email || "" };
  const abas: [string, string][] = admin
    ? [["usuarios", "Usuários e permissões"], ["auditoria", "Auditoria"], ["integra", "Integrações"], ["modelos", "Modelos de planilha"], ["lixeira", "Lixeira"], ["aparencia", "Aparência"], ["conta", "Minha conta"]]
    : [["integra", "Minhas conexões"], ["aparencia", "Aparência"], ["conta", "Minha conta"]];
  const aba = abas.some(([k]) => k === sp.aba) ? sp.aba! : abas[0][0];

  let corpo: React.ReactNode = null;
  if (aba === "usuarios") corpo = <UsuariosV2 meId={me.id} />;
  else if (aba === "aparencia") corpo = <AparenciaV2 inicial={await lerPreferencias(me.id)} userId={me.id} nome={me.nome || me.email} />;
  else if (aba === "conta") corpo = (
    <Painel titulo="Minha conta">
      <dl className="grid max-w-[520px] grid-cols-[110px_1fr] gap-x-4 gap-y-2.5 text-[13.5px]">
        <dt className="text-[var(--v2-mudo)]">Nome</dt><dd className="font-medium text-[var(--v2-tinta)]">{me.nome || "—"}</dd>
        <dt className="text-[var(--v2-mudo)]">E-mail</dt><dd className="text-[var(--v2-texto)]">{me.email}</dd>
        <dt className="text-[var(--v2-mudo)]">Cargo</dt><dd className="text-[var(--v2-texto)]">{ROLE_LABELS[papel] || papel}</dd>
        <dt className="text-[var(--v2-mudo)]">Login</dt><dd className="text-[var(--v2-texto)]">E-mail e senha, como hoje · <Link href="/recuperar-senha" className="text-[var(--v2-tinta)] underline">trocar senha</Link></dd>
      </dl>
      <p className="mt-3 border-t border-[var(--v2-linha)] pt-2.5 text-xs text-[var(--v2-fraco)]">Segurança de acesso sem mudanças na V2.</p>
    </Painel>
  );
  else if (aba === "integra") {
    const subs: [string, string][] = admin ? [["empresa", "Da empresa"], ["minhas", "Minhas conexões"], ["equipe", "Conexões da equipe"]] : [["minhas", "Minhas conexões"]];
    const sub = subs.some(([k]) => k === sp.sub) ? sp.sub! : subs[0][0];
    corpo = (
      <div className="grid gap-4">
        {subs.length > 1 && <div role="tablist" aria-label="Integrações" className="inline-flex w-fit rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-[3px]">{subs.map(([k, t]) => <Link key={k} href={`?aba=integra&sub=${k}`} role="tab" aria-selected={sub === k} className={`inline-flex h-8 items-center rounded-lg px-3 font-medium ${sub === k ? "bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "text-[var(--v2-mudo)] hover:text-[var(--v2-tinta)]"}`}>{t}</Link>)}</div>}
        {sub === "empresa" ? <><IntegracoesEmpresaV2 /><BackupDriveV2 /><p className="text-xs text-[var(--v2-fraco)]">Integrações da empresa valem para todo mundo e só o administrador muda.</p></> : <div><McpV2 parte={sub === "equipe" ? "equipe" : "minhas"} /></div>}
      </div>
    );
  } else if (aba === "modelos") corpo = (
    <Painel titulo="Modelos de planilha">
      <p className="mb-3 text-[13.5px] text-[var(--v2-texto)]">Esta parte ainda não foi feita. Ela traz:</p>
      <ul className="grid gap-1.5 text-[13px] text-[var(--v2-mudo)]">
        {["Modelos com colunas, validações e regras para reaproveitar", "Modelos que já vêm com linhas (Estadual, Municipal por região ou Brasil)", "Usar um modelo ao criar uma planilha nova"].map((t) => <li key={t} className="flex gap-2"><span className="text-[var(--v2-fraco)]">•</span>{t}</li>)}
      </ul>
    </Painel>
  );
  else if (aba === "lixeira") {
    const desde = new Date(Date.now() - DIAS_NA_LIXEIRA * 864e5);
    await ensureAuditoriaGeral();
    const [planilhas, linhas] = await Promise.all([
      listarLixeira(),
      prisma.contact.findMany({ where: { deletedAt: { gte: desde } }, select: { id: true, cidade: true, estado: true, deletedAt: true, base: { select: { name: true } } }, orderBy: { deletedAt: "desc" }, take: 500 }),
    ]);
    const quem = linhas.length ? new Map((await prisma.$queryRaw<{ alvoId: string; atorNome: string | null }[]>`SELECT DISTINCT ON ("alvoId") "alvoId","atorNome" FROM "AuditoriaGeral" WHERE "acao" = 'exclusao.contato' AND "alvoId" = ANY(${linhas.map((l) => l.id)}) ORDER BY "alvoId","em" DESC`).map((r) => [r.alvoId, r.atorNome])) : new Map<string, string | null>();
    const itens: ItemLx[] = [
      ...planilhas.map((p) => ({ id: p.id, tipo: "planilha" as const, titulo: p.nome, por: p.apagadoPorNome, em: p.apagadoEm.toISOString(), detalhe: `${p.contatos.toLocaleString("pt-BR")} linhas` })),
      ...linhas.map((l) => ({ id: l.id, tipo: "linha" as const, titulo: `Linha ${l.cidade || "sem cidade"}${l.estado ? ` · ${l.estado}` : ""}`, por: quem.get(l.id) ?? null, em: l.deletedAt!.toISOString(), detalhe: `${tipoOrgao(l.base.name)} · ${regiaoDoNomeDaBase(l.base.name) || l.base.name}` })),
    ];
    corpo = <LixeiraV2 itens={itens} />;
  } else if (aba === "auditoria") {
    await ensureAuditoriaGeral();
    const cat = CATS.find(([k]) => k === sp.cat) || CATS[0];
    const ev = (await prisma.$queryRaw<{ seq: bigint; em: Date; acao: string; atorNome: string | null; alvoNome: string | null; ip: string | null }[]>`SELECT "seq","em","acao","atorNome","alvoNome","ip" FROM "AuditoriaGeral" ORDER BY "seq" DESC LIMIT 400`).filter((e) => cat[2](e.acao)).slice(0, 80);
    corpo = (
      <Painel titulo={<span className="flex flex-wrap items-center gap-3">Linha do tempo<span className="flex-1" /><a href={`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/api/auditoria/export`} className="inline-flex h-[38px] items-center rounded-[10px] border border-[var(--v2-linha)] px-3.5 text-[13px] font-medium text-[var(--v2-mudo)] hover:text-[var(--v2-tinta)]">Exportar</a><VerificarAuditoria /></span>}>
        <div className="mb-3 flex flex-wrap gap-1.5">{CATS.map(([k, t]) => <Link key={k} href={`?aba=auditoria&cat=${k}`} className={`rounded-full border px-2.5 py-1 text-xs font-medium ${cat[0] === k ? "border-[var(--v2-pri)] bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "border-[var(--v2-linha)] text-[var(--v2-mudo)] hover:text-[var(--v2-tinta)]"}`}>{t}</Link>)}</div>
        {ev.length === 0 ? <p className="py-6 text-center text-[var(--v2-fraco)]">Nenhum registro nesta categoria.</p> : (
          <ol className="relative ml-1.5 border-l border-[var(--v2-linha)] pl-5">
            {ev.map((e) => (
              <li key={String(e.seq)} className="relative pb-3.5 last:pb-0">
                <i className={`absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-[var(--v2-sup)] ${COR(e.acao)}`} />
                <b className="font-semibold text-[var(--v2-tinta)]">{e.atorNome || "Sistema"} {FRASE[e.acao] || e.acao}{e.alvoNome ? ` ${e.alvoNome}` : ""}</b>
                <div className="text-xs text-[var(--v2-fraco)]">{e.em.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}{e.ip ? ` · IP ${e.ip.replace(/\.\d+\.\d+(?=\.\d+$)/, ".x.x")}` : ""}</div>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-3 border-t border-[var(--v2-linha)] pt-2.5 text-xs text-[var(--v2-fraco)]">Cada registro leva o hash do anterior: qualquer alteração quebra a corrente e aparece na verificação.</p>
      </Painel>
    );
  }

  return (
    <div className="mx-auto max-w-[1280px]">
      <div className="mb-4 flex flex-wrap gap-1.5">{abas.map(([k, t]) => <Link key={k} href={`?aba=${k}`} aria-current={aba === k ? "page" : undefined} className={`rounded-full border px-3 py-1.5 text-[12.5px] font-medium ${aba === k ? "border-[var(--v2-pri)] bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "border-[var(--v2-linha)] bg-[var(--v2-sup)] text-[var(--v2-mudo)] hover:text-[var(--v2-tinta)]"}`}>{t}</Link>)}</div>
      {corpo}
    </div>
  );
}
