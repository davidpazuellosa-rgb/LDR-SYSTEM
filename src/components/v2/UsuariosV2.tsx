"use client";

// Configurações › Usuários e permissões (V2, admin), como na maquete: tabela com busca, filtros e
// ordem; cargo, situação, último acesso, V2 ligada e o que cada cargo pode; convidar, reenviar
// convite, desativar (com motivo) e reativar. Usa a API de usuários de sempre.
import { useCallback, useEffect, useState } from "react";
import { apiPath } from "@/lib/path";
import { useToast } from "@/components/Toast";
import TabelaPadrao, { type ColunaV2 } from "@/components/v2/TabelaPadrao";
import Avatar from "@/components/v2/Avatar";

type Perm = { acao: string; rotulo: string; ligado: boolean; doCargo: boolean };
type U = { id: string; name: string | null; email: string; role: string; pending: boolean; desativado: boolean; ultimoAcesso: string | null; motivo: string | null; v2: boolean; permissoes: Perm[] };
const CARGO: Record<string, string> = { admin: "Administrador", ldr: "LDR", prevendedor: "Pré-vendedor" };
const situacao = (u: U) => (u.desativado ? "desativado" : u.pending ? "convite" : "ativo");
const SIT = { ativo: ["Ativo", "bg-[var(--v2-verde-suave)] text-[var(--v2-verde)]"], convite: ["Convite pendente", "bg-[var(--v2-ambar-suave)] text-[var(--v2-ambar)]"], desativado: ["Desativado", "bg-[var(--v2-hover)] text-[var(--v2-mudo)]"] } as const;
const quando = (iso: string | null) => { if (!iso) return "nunca entrou"; const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000); if (m < 2) return "agora"; if (m < 60) return `há ${m} min`; const h = Math.round(m / 60); if (h < 24) return `há ${h} h`; const d = Math.round(h / 24); return d === 1 ? "ontem" : d < 31 ? `há ${d} dias` : `há ${Math.round(d / 30)} ${Math.round(d / 30) === 1 ? "mês" : "meses"}`; };
const btnS = "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--v2-linha)] px-3 text-[12.5px] font-medium text-[var(--v2-texto)] hover:border-[var(--v2-fraco)]";
const campo = "h-[38px] w-full rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3 text-[13.5px] text-[var(--v2-texto)] outline-none focus:border-[var(--v2-pri)]";

export default function UsuariosV2({ meId }: { meId: string }) {
  const toast = useToast();
  const [us, setUs] = useState<U[] | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [convite, setConvite] = useState(false);
  const [desat, setDesat] = useState<U | null>(null);
  const [linkConvite, setLinkConvite] = useState<{ email: string; link: string } | null>(null);
  const carregar = useCallback(async () => {
    const r = await fetch(apiPath("/api/users")).catch(() => null);
    if (!r?.ok) { toast.error("Não foi possível carregar os usuários."); setUs([]); return; }
    setUs(await r.json());
  }, [toast]);
  useEffect(() => { carregar(); }, [carregar]);
  const patch = async (u: U, corpo: Record<string, unknown>, ok: string) => {
    const r = await fetch(apiPath(`/api/users/${u.id}`), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (!r?.ok) { toast.error("Não foi possível salvar.", d?.error || ""); return; }
    if (d?.inviteLink) { setLinkConvite({ email: u.email, link: d.inviteLink }); carregar(); return; }
    toast.success(ok, corpo.action === "reinvite" && d?.emailSent === false ? "O e-mail não saiu; confira a integração de e-mail." : undefined);
    carregar();
  };

  if (!us) return <p className="py-16 text-center text-[var(--v2-fraco)]">Carregando usuários…</p>;
  const colunas: ColunaV2<U>[] = [
    { chave: "p", titulo: "Pessoa", celula: (u) => <span className={`flex items-center gap-2.5 ${u.desativado ? "opacity-60" : ""}`}><Avatar a={{ userId: u.id, nome: u.name || u.email }} tamanho={30} /><span><b className="block font-semibold text-[var(--v2-tinta)]">{u.name || u.email.split("@")[0]}</b><small className="text-[var(--v2-fraco)]">{u.email}</small></span></span> },
    { chave: "c", titulo: "Cargo", celula: (u) => u.desativado || u.id === meId ? (u.role === "admin" ? <span className="rounded-full bg-[var(--v2-pri-suave)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--v2-tinta)]">Administrador</span> : CARGO[u.role] || u.role) : (
      <select aria-label={`Cargo de ${u.name || u.email}`} value={u.role} onChange={(e) => patch(u, { role: e.target.value }, "Cargo alterado.")} className="h-8 rounded-lg border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-2 text-[12.5px] text-[var(--v2-texto)]">{Object.entries(CARGO).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
    ) },
    { chave: "s", titulo: "Situação", celula: (u) => <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${SIT[situacao(u)][1]}`} title={u.motivo ? `Motivo: ${u.motivo}` : undefined}>{SIT[situacao(u)][0]}</span> },
    { chave: "u", titulo: "Último acesso", celula: (u) => <span className="whitespace-nowrap text-[var(--v2-mudo)]">{u.pending ? "convite enviado" : quando(u.ultimoAcesso)}</span> },
    { chave: "v2", titulo: "V2", celula: (u) => u.desativado ? <span className="text-[var(--v2-fraco)]">—</span> : <button type="button" role="switch" aria-checked={u.v2} aria-label={`V2 para ${u.name || u.email}`} onClick={() => patch(u, { action: "v2", ligado: !u.v2 }, u.v2 ? "V2 desligada para a pessoa." : "V2 liberada para a pessoa.")} className={`relative h-5 w-9 rounded-full transition ${u.v2 ? "bg-[var(--v2-pri)]" : "bg-[var(--v2-linha)]"}`}><i className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${u.v2 ? "left-[18px]" : "left-0.5"}`} /></button> },
    { chave: "pm", titulo: "Permissões", celula: (u) => u.role === "admin" ? <span className="text-[var(--v2-fraco)]">Todas</span> : u.desativado ? <span className="text-[var(--v2-fraco)]">—</span> : (
      <button type="button" onClick={() => setAberto(u.id)} aria-haspopup="dialog" className={btnS}>{u.permissoes.filter((p) => p.ligado).length} de {u.permissoes.length} ▾</button>
    ) },
    { chave: "a", titulo: "", direita: true, celula: (u) => u.desativado ? <button type="button" className={btnS} onClick={() => patch(u, { action: "reativar" }, "Conta reativada.")}>Reativar</button>
      : u.pending ? <button type="button" className={btnS} onClick={() => patch(u, { action: "reinvite" }, "Convite reenviado.")}>Reenviar</button>
      : <span className="inline-flex items-center gap-1">
        <button type="button" className={btnS} onClick={() => { if (confirm(u.id === meId ? "Gerar um link para você criar uma senha nova? A senha atual deixa de funcionar (você continua logado aqui)." : `Gerar um link para ${u.name || u.email} criar uma senha nova? A senha atual deixa de funcionar.`)) patch(u, { action: "reinvite" }, "Link para redefinir a senha enviado por e-mail."); }}>Redefinir senha</button>
        {u.id !== meId && <button type="button" onClick={() => setDesat(u)} title="Desativar" aria-label={`Desativar ${u.name || u.email}`} className="grid h-8 w-8 place-items-center rounded-lg text-[var(--v2-mudo)] hover:bg-[var(--v2-vermelho-suave)] hover:text-[var(--v2-vermelho)]"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m9 9 6 6M15 9l-6 6" /></svg></button>}
      </span> },
  ];
  return (
    <>
      <TabelaPadrao
        linhas={us}
        colunas={colunas}
        chaveDa={(u) => u.id}
        buscaEm={(u) => `${u.name || ""} ${u.email}`}
        placeholder="Buscar nome ou e-mail…"
        filtros={[{ chave: "cargo", titulo: "Cargo", opcoes: Object.entries(CARGO) as [string, string][], valor: (u) => u.role }, { chave: "st", titulo: "Situação", opcoes: [["ativo", "Ativo"], ["convite", "Convite pendente"], ["desativado", "Desativado"]], valor: situacao }]}
        ordens={[{ chave: "n", titulo: "Nome (A–Z)", valor: (u) => (u.name || u.email).toLowerCase() }, { chave: "u", titulo: "Último acesso", valor: (u) => -(u.ultimoAcesso ? new Date(u.ultimoAcesso).getTime() : 0) }, { chave: "c", titulo: "Cargo", valor: (u) => u.role }]}
        acoes={<button type="button" onClick={() => setConvite(true)} className="inline-flex h-[38px] items-center gap-2 rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)]">+ Convidar pessoa</button>}
        vazio="Ninguém encontrado."
      />
      <p className="mt-2.5 text-xs text-[var(--v2-fraco)]">Pessoa desativada não é apagada: a conta fica guardada com data, motivo e quem desativou.</p>
      {(() => { const u = us.find((x) => x.id === aberto); return u && (
        <Modal titulo={`Permissões de ${u.name || u.email}`} onFechar={() => setAberto(null)}>
          <p className="mb-2 text-[13px] text-[var(--v2-mudo)]">O cargo ({CARGO[u.role] || u.role}) dá o ponto de partida; o que você mudar aqui vale só para esta pessoa e fica na auditoria.</p>
          {u.permissoes.map((p) => (
            <div key={p.acao} className="flex items-center gap-2.5 border-b border-[var(--v2-linha)] py-2 text-[13.5px] last:border-0">
              <input id={`pm-${u.id}-${p.acao}`} type="checkbox" checked={p.ligado} onChange={(e) => patch(u, { action: "permissao", acao: p.acao, ligado: e.target.checked }, `${p.rotulo}: ${e.target.checked ? "ligado" : "desligado"}.`)} />
              <label htmlFor={`pm-${u.id}-${p.acao}`} className="flex-1 cursor-pointer text-[var(--v2-texto)]">{p.rotulo}</label>
              {p.doCargo ? <span className="text-[11px] text-[var(--v2-fraco)]">do cargo</span> : <button type="button" onClick={() => patch(u, { action: "permissao", acao: p.acao, ligado: null }, `${p.rotulo}: volta ao que o cargo dá.`)} className="text-[11px] text-[var(--v2-mudo)] underline hover:text-[var(--v2-tinta)]">voltar ao cargo</button>}
            </div>
          ))}
          <div className="mt-4 flex justify-end"><button type="button" onClick={() => setAberto(null)} className="h-[38px] rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)]">Pronto</button></div>
        </Modal>
      ); })()}
      {convite && <Convite onFechar={() => setConvite(false)} onFeito={(aviso, link, email) => { setConvite(false); if (link && email) setLinkConvite({ email, link }); else toast.success("Convite enviado.", aviso); carregar(); }} />}
      {linkConvite && (
        <Modal titulo="Link do convite" onFechar={() => setLinkConvite(null)}>
          <p className="mb-3 text-[13px] text-[var(--v2-mudo)]">O e-mail do sistema ainda não está configurado. Copie o link e mande para <b className="text-[var(--v2-tinta)]">{linkConvite.email}</b> (por WhatsApp, por exemplo). Ele serve para a pessoa criar a própria senha e vale uma vez.</p>
          <div className="flex items-center gap-2 rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-hover)] px-3 py-2"><code className="min-w-0 flex-1 truncate font-mono text-[12px] text-[var(--v2-tinta)]">{linkConvite.link}</code><button type="button" onClick={() => navigator.clipboard?.writeText(linkConvite.link).then(() => toast.success("Link copiado.")).catch(() => toast.error("Não foi possível copiar.", "Selecione o link e copie."))} className="shrink-0 rounded-lg px-2 py-1 text-[12px] font-semibold text-[var(--v2-tinta)] hover:bg-[var(--v2-sup)]">Copiar</button></div>
          <div className="mt-4 flex justify-end"><button type="button" onClick={() => setLinkConvite(null)} className="h-[38px] rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)]">Pronto</button></div>
        </Modal>
      )}
      {desat && (
        <Modal titulo={`Desativar ${desat.name || desat.email}?`} onFechar={() => setDesat(null)}>
          <form onSubmit={async (e) => { e.preventDefault(); const motivo = (e.currentTarget.elements.namedItem("m") as HTMLInputElement).value; const r = await fetch(apiPath(`/api/users/${desat.id}`), { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo }) }).catch(() => null); if (!r?.ok) { toast.error("Não foi possível desativar.", (await r?.json().catch(() => ({})))?.error || ""); return; } setDesat(null); toast.success("Conta desativada."); carregar(); }}>
            <p className="mb-3 text-[13px] text-[var(--v2-mudo)]">A pessoa perde o acesso na hora. Dá para reativar depois.</p>
            <label className="grid gap-1 text-xs font-medium text-[var(--v2-mudo)]">Motivo<input name="m" autoFocus placeholder="Ex.: saiu da empresa" className={campo} /></label>
            <div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => setDesat(null)} className="h-[38px] rounded-[10px] border border-[var(--v2-linha)] px-3.5 font-medium text-[var(--v2-mudo)]">Cancelar</button><button type="submit" className="h-[38px] rounded-[10px] bg-[var(--v2-vermelho)] px-3.5 font-semibold text-white">Desativar</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}

function Modal({ titulo, onFechar, children }: { titulo: string; onFechar: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[rgba(13,33,73,.35)] p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div role="dialog" aria-modal="true" aria-label={titulo} className="w-[min(440px,100%)] rounded-[16px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-5 shadow-2xl"><h2 className="mb-1 text-[17px] font-semibold text-[var(--v2-tinta)]">{titulo}</h2>{children}</div>
    </div>
  );
}

function Convite({ onFechar, onFeito }: { onFechar: () => void; onFeito: (aviso?: string, link?: string, email?: string) => void }) {
  const toast = useToast();
  const [f, setF] = useState({ name: "", email: "", role: "ldr" });
  const [enviando, setEnviando] = useState(false);
  return (
    <Modal titulo="Convidar pessoa" onFechar={onFechar}>
      <form onSubmit={async (e) => { e.preventDefault(); setEnviando(true); const r = await fetch(apiPath("/api/users"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) }).catch(() => null); const d = await r?.json().catch(() => ({})); setEnviando(false); if (!r?.ok) { toast.error("Não foi possível convidar.", d?.error || ""); return; } onFeito(d?.emailSent === false ? "O e-mail não saiu; reenvie depois." : `O link vai só para ${f.email}.`, d?.inviteLink, f.email); }}>
        <p className="mb-3 text-[13px] text-[var(--v2-mudo)]">A pessoa recebe um e-mail para criar a própria senha.</p>
        <label className="mb-3 grid gap-1 text-xs font-medium text-[var(--v2-mudo)]">Nome<input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={campo} /></label>
        <label className="mb-3 grid gap-1 text-xs font-medium text-[var(--v2-mudo)]">E-mail<input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className={campo} /></label>
        <label className="grid gap-1 text-xs font-medium text-[var(--v2-mudo)]">Cargo<select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} className={campo}>{Object.entries(CARGO).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <div className="mt-4 flex justify-end gap-2"><button type="button" onClick={onFechar} className="h-[38px] rounded-[10px] border border-[var(--v2-linha)] px-3.5 font-medium text-[var(--v2-mudo)]">Cancelar</button><button type="submit" disabled={enviando} className="h-[38px] rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)] disabled:opacity-50">Enviar convite</button></div>
      </form>
    </Modal>
  );
}
