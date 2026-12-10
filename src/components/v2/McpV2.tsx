"use client";

// Configurações › Integrações (V2), como na maquete: "Minha IA (MCP)" (cada pessoa conecta a própria
// IA, escolhe o que ela pode ver e a validade; a chave aparece uma vez) e, para o admin,
// "Conexões da equipe" (ver e revogar). Usa /api/v2/mcp; o servidor da IA é /api/mcp.
import { useCallback, useEffect, useState } from "react";
import { apiPath } from "@/lib/path";
import { useToast } from "@/components/Toast";
import TabelaPadrao, { type ColunaV2 } from "@/components/v2/TabelaPadrao";
import Avatar from "@/components/v2/Avatar";
import type { Chave } from "@/lib/mcp";

const IAS = ["Claude", "ChatGPT", "Gemini", "Outra"];
const ESCOPOS: [string, string][] = [["metas", "Ver minhas metas e rendimento"], ["prazos", "Ver meus prazos"], ["linhas", "Ver minhas linhas a preencher"], ["correcoes", "Ver minha fila de correções"], ["equipe", "Ver tudo da equipe (só administrador)"], ["escrita", "Criar metas e prazos pela IA (só administrador)"]];
const dm = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "—");
const uso = (iso: string | null) => { if (!iso) return "nunca"; const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000); return m < 60 ? `há ${Math.max(1, m)} min` : m < 1440 ? `hoje ${new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : `há ${Math.round(m / 1440)} dias`; };
const seg = (on: boolean) => `h-8 rounded-lg px-3 font-medium ${on ? "bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "text-[var(--v2-mudo)] hover:text-[var(--v2-tinta)]"}`;
const rot = "mb-2 mt-4 block text-[12px] font-semibold text-[var(--v2-tinta)]";

function Copiar({ valor, rotulo }: { valor: string; rotulo: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-hover)] px-3 py-2">
      <code className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-[var(--v2-tinta)]">{valor}</code>
      <button type="button" onClick={() => navigator.clipboard?.writeText(valor).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); })} aria-label={`Copiar ${rotulo}`} className="shrink-0 rounded-lg px-2 py-1 text-[12px] font-semibold text-[var(--v2-tinta)] hover:bg-[var(--v2-sup)]">{ok ? "Copiado" : "Copiar"}</button>
    </div>
  );
}

export default function McpV2({ parte }: { parte: "minhas" | "equipe" }) {
  const toast = useToast();
  const [d, setD] = useState<{ minha: Chave | null; equipe: (Chave & { nome: string })[] | null } | null>(null);
  const [f, setF] = useState({ ia: "Claude", escopos: ["metas", "prazos", "linhas", "correcoes"], validade: "90" });
  const [nova, setNova] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);
  const carregar = useCallback(async () => {
    const r = await fetch(apiPath("/api/v2/mcp")).catch(() => null);
    if (r?.ok) setD(await r.json());
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  const admin = !!d?.equipe;
  const escoposVisiveis = ESCOPOS.filter(([k]) => !["equipe", "escrita"].includes(k) || admin);
  const servidor = typeof window === "undefined" ? "" : `${window.location.origin}${apiPath("/api/mcp")}`;

  async function gerar() {
    setGerando(true);
    const r = await fetch(apiPath("/api/v2/mcp"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) }).catch(() => null);
    const x = await r?.json().catch(() => ({}));
    setGerando(false);
    if (!r?.ok) { toast.error("Não foi possível gerar a chave.", x?.error || ""); return; }
    setNova(x.chave);
    carregar();
  }
  async function revogarChave(id: string, minha: boolean) {
    if (!confirm(minha ? "Desconectar sua IA? A chave para de funcionar na hora." : "Revogar esta chave? O acesso é cortado na hora.")) return;
    const r = await fetch(apiPath(`/api/v2/mcp?id=${encodeURIComponent(id)}`), { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast.error("Não foi possível revogar.", (await r?.json().catch(() => ({})))?.error || ""); return; }
    toast.success(minha ? "IA desconectada." : "Chave revogada.");
    if (minha) setNova(null);
    carregar();
  }

  if (!d) return <p className="py-6 text-center text-[var(--v2-fraco)]">Carregando…</p>;

  if (parte === "equipe") {
    const l = d.equipe || [];
    const colunas: ColunaV2<Chave & { nome: string }>[] = [
      { chave: "p", titulo: "Pessoa", celula: (c) => <span className="flex items-center gap-2.5"><Avatar a={{ userId: c.userId, nome: c.nome }} tamanho={28} /><b className="font-semibold text-[var(--v2-tinta)]">{c.nome}</b></span> },
      { chave: "ia", titulo: "IA", celula: (c) => c.ia },
      { chave: "pode", titulo: "Pode", celula: (c) => <span className="inline-flex gap-1"><span className="rounded-full bg-[var(--v2-hover)] px-2 py-0.5 text-[11px] font-semibold text-[var(--v2-mudo)]">{c.escopos.includes("escrita" as never) ? "ver e criar" : "só ver"}</span><span className="rounded-full bg-[var(--v2-hover)] px-2 py-0.5 text-[11px] font-semibold text-[var(--v2-mudo)]">{c.escopos.length} de {admin ? ESCOPOS.length : ESCOPOS.length - 2}</span></span> },
      { chave: "u", titulo: "Último uso", celula: (c) => <span className="text-[var(--v2-mudo)]">{uso(c.ultimoUso)}{c.usos ? ` · ${c.usos} usos` : ""}</span> },
      { chave: "e", titulo: "Expira", celula: (c) => dm(c.expiraEm) },
      { chave: "a", titulo: "", direita: true, celula: (c) => <button type="button" onClick={() => revogarChave(c.id, false)} className="inline-flex h-8 items-center rounded-lg border border-[var(--v2-linha)] px-3 text-[12.5px] font-medium text-[var(--v2-vermelho)] hover:bg-[var(--v2-vermelho-suave)]">Revogar</button> },
    ];
    return (
      <>
        <TabelaPadrao linhas={l} colunas={colunas} chaveDa={(c) => c.id} buscaEm={(c) => `${c.nome} ${c.ia}`} placeholder="Buscar pessoa ou IA…"
          filtros={[{ chave: "ia", titulo: "IA", opcoes: IAS.map((x) => [x, x] as [string, string]), valor: (c) => c.ia }]}
          ordens={[{ chave: "p", titulo: "Pessoa (A–Z)", valor: (c) => c.nome.toLowerCase() }, { chave: "exp", titulo: "Expira primeiro", valor: (c) => c.expiraEm }]}
          acoes={<span className="whitespace-nowrap rounded-full bg-[var(--v2-hover)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--v2-mudo)]">{l.length} {l.length === 1 ? "chave ativa" : "chaves ativas"}</span>} vazio="Ninguém conectou uma IA ainda." />
        <p className="mt-2.5 text-xs text-[var(--v2-fraco)]">Revogar corta o acesso na hora e fica na auditoria.</p>
      </>
    );
  }

  const m = d.minha;
  return (
    <>
      <section className="rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-[18px]">
        <div className="mb-3 flex items-center gap-3"><h3 className="flex-1 text-[14px] font-semibold text-[var(--v2-tinta)]">Minha IA (MCP)</h3><span className="rounded-full bg-[var(--v2-pri-suave)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--v2-tinta)]">só você</span></div>
        <div className="flex items-center gap-3 rounded-[12px] bg-[var(--v2-hover)] px-4 py-3">
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${m ? "bg-[var(--v2-verde-suave)] text-[var(--v2-verde)]" : "bg-[var(--v2-sup)] text-[var(--v2-mudo)]"}`}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">{m ? <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></> : <path d="M9 7V3M15 7V3M7 7h10v4a5 5 0 0 1-10 0zM12 16v5" />}</svg></span>
          <div className="min-w-0 flex-1">{m ? <><b className="block text-[var(--v2-tinta)]">Conectado ao {m.ia}</b><small className="text-[var(--v2-mudo)]">Criada em {dm(m.criadaEm)} · último uso {uso(m.ultimoUso)} · expira em {dm(m.expiraEm)}</small></> : <><b className="block text-[var(--v2-tinta)]">Nenhuma IA conectada</b><small className="text-[var(--v2-mudo)]">Conecte a IA que você usa para ela ver suas informações do LDR Hub.</small></>}</div>
          {m && <button type="button" onClick={() => revogarChave(m.id, true)} className="h-[38px] shrink-0 rounded-[10px] border border-[var(--v2-linha)] px-3.5 font-medium text-[var(--v2-vermelho)] hover:bg-[var(--v2-vermelho-suave)]">Desconectar</button>}
        </div>

        {nova && (
          <div className="mt-4 rounded-[12px] border border-[var(--v2-pri)] p-4">
            <span className={rot.replace("mt-4", "mt-0")}>Endereço do servidor</span><Copiar valor={servidor} rotulo="endereço" />
            <span className={rot}>Sua chave (aparece só agora)</span><Copiar valor={nova} rotulo="chave" />
            <small className="mt-2 block text-[var(--v2-mudo)]">Na sua IA, adicione um conector (MCP) com esse endereço e use a chave como token (Authorization: Bearer). Guarde a chave: depois ela fica escondida.</small>
          </div>
        )}

        {m ? (
          <><span className={rot}>O que a IA pode fazer</span><div className="grid gap-1.5 sm:grid-cols-2">{escoposVisiveis.map(([k, t]) => <span key={k} className={`flex items-center gap-2 text-[13px] ${m.escopos.includes(k as never) ? "text-[var(--v2-texto)]" : "text-[var(--v2-fraco)] line-through"}`}>{m.escopos.includes(k as never) ? "✓" : "–"} {t}</span>)}</div></>
        ) : (
          <>
            <span className={rot}>IA que você usa</span>
            <div role="group" aria-label="IA" className="inline-flex flex-wrap rounded-[10px] border border-[var(--v2-linha)] p-[3px]">{IAS.map((x) => <button key={x} type="button" aria-pressed={f.ia === x} onClick={() => setF({ ...f, ia: x })} className={seg(f.ia === x)}>{x}</button>)}</div>
            <span className={rot}>O que a IA pode fazer</span>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {escoposVisiveis.map(([k, t]) => <label key={k} className="flex cursor-pointer items-center gap-2 text-[13px] text-[var(--v2-texto)]"><input type="checkbox" checked={f.escopos.includes(k)} onChange={(e) => setF({ ...f, escopos: e.target.checked ? [...f.escopos, k] : f.escopos.filter((x) => x !== k) })} />{t}</label>)}
              <label className="flex items-center gap-2 text-[13px] text-[var(--v2-fraco)]" title="Chega numa próxima etapa"><input type="checkbox" disabled />Preencher e corrigir linhas por mim <span className="rounded-full bg-[var(--v2-ambar-suave)] px-2 text-[10.5px] font-semibold text-[var(--v2-ambar)]">em breve</span></label>
            </div>
            <span className={rot}>Validade da chave</span>
            <div role="group" aria-label="Validade" className="inline-flex rounded-[10px] border border-[var(--v2-linha)] p-[3px]">{([["30", "30 dias"], ["90", "90 dias"], ["365", "1 ano"]] as const).map(([v, t]) => <button key={v} type="button" aria-pressed={f.validade === v} onClick={() => setF({ ...f, validade: v })} className={seg(f.validade === v)}>{t}</button>)}</div>
            <div className="mt-4"><button type="button" onClick={gerar} disabled={gerando || !f.escopos.length} className="inline-flex h-[38px] items-center gap-2 rounded-[10px] bg-[var(--v2-pri)] px-4 font-semibold text-[var(--v2-pri-txt)] disabled:opacity-50">{gerando ? "Gerando…" : "Gerar chave e conectar"}</button></div>
          </>
        )}

        <div className="mt-4 rounded-[12px] bg-[var(--v2-hover)] px-4 py-3 text-[13px]">
          <b className="text-[var(--v2-tinta)]">Exemplos do que pedir à sua IA</b>
          <ul className="mt-1.5 grid gap-1 text-[var(--v2-mudo)]"><li>“Quais são meus prazos desta semana? Coloque na minha agenda.”</li><li>“Quanto falta para minha meta de hoje?”</li><li>“Quais linhas da minha carteira estão sem e-mail?”</li></ul>
        </div>
      </section>
      <p className="mt-2.5 text-xs text-[var(--v2-fraco)]">A IA só vê o que as suas permissões deixam: os seus dados e, para o administrador, os da equipe se ele marcar “Ver tudo da equipe”. Cada uso fica na auditoria, e o administrador pode desconectar.</p>
    </>
  );
}
