"use client";

// Escolha do que a IA pode ver e por quanto tempo; ao autorizar, volta para a IA com o código.
import { useState } from "react";
import { apiPath } from "@/lib/path";

const ESCOPOS: [string, string][] = [["metas", "Ver minhas metas e rendimento"], ["prazos", "Ver meus prazos"], ["linhas", "Ver minhas linhas a preencher"], ["correcoes", "Ver minha fila de correções"], ["equipe", "Ver tudo da equipe (só administrador)"], ["escrita", "Criar metas e prazos pela IA (só administrador)"]];
type Pedido = { client_id: string; redirect_uri: string; code_challenge: string; state: string; scope: string };

export default function AutorizarIa({ ia, pessoa, pedido, admin, retorno, conhecido }: { ia: string; pessoa: string; pedido: Pedido; admin: boolean; retorno: string; conhecido: boolean }) {
  const ESC = ESCOPOS.filter(([k]) => !["equipe", "escrita"].includes(k) || admin);
  // Quem pede pela URL só pré-marca as permissões comuns: "equipe" e "escrita" a pessoa marca com a própria mão.
  const pedidos = pedido.scope.split(/\s+/).filter((s) => ESC.some(([k]) => k === s) && s !== "equipe" && s !== "escrita");
  const [escopos, setEscopos] = useState<string[]>(pedidos.length ? pedidos : ESC.filter(([k]) => k !== "escrita").map(([k]) => k));
  const [validade, setValidade] = useState("90");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  async function autorizar() {
    setEnviando(true); setErro("");
    const r = await fetch(apiPath("/api/oauth/autorizar"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...pedido, escopos, validade }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (!r?.ok || !d?.url) { setEnviando(false); setErro(d?.error || "Não foi possível autorizar agora."); return; }
    window.location.href = d.url;
  }
  function negar() {
    const u = new URL(pedido.redirect_uri);
    u.searchParams.set("error", "access_denied");
    if (pedido.state) u.searchParams.set("state", pedido.state);
    window.location.href = u.toString();
  }
  const seg = (on: boolean) => `h-8 flex-1 rounded-lg px-3 font-medium ${on ? "bg-[#0d2149] text-white" : "text-[#64748b] hover:text-[#0d2149]"}`;
  return (
    <>
      <div className="mb-4 flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-[12px] bg-[#e8edf8] text-[#0d2149]"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M9 7V3M15 7V3M7 7h10v4a5 5 0 0 1-10 0zM12 16v5" /></svg></span>
        <div><h1 className="text-[18px] font-semibold text-[#0d2149]">Conectar {ia} ao LDR Hub</h1>{pessoa && <p className="text-[12.5px] text-[#64748b]">Entrando como {pessoa}</p>}</div>
      </div>
      <div className={`mb-3 rounded-[10px] px-3 py-2.5 text-[12.5px] ${conhecido ? "bg-[#f1f5f9] text-[#334155]" : "bg-[#fff4e0] text-[#8a5300]"}`}>
        {conhecido ? <>Ao permitir, você volta para <b>{retorno}</b>.</> : <><b>Atenção:</b> este pedido volta para <b>{retorno}</b>, um site que não reconhecemos. Só continue se foi você mesmo quem iniciou esta conexão agora; na dúvida, clique em “Não permitir”.</>}
      </div>
      <p className="mb-3 text-[#64748b]">{admin ? "Sem “Criar metas e prazos”, a IA não muda nada. Com “Ver tudo da equipe”, ela enxerga os dados de todo mundo. Com “Criar metas e prazos”, ela cria, mas só depois da sua confirmação." : "A IA vai ver só as suas informações, sem mudar nada."} Escolha o que ela pode ver:</p>
      <div className="grid gap-2">
        {ESC.map(([k, t]) => <label key={k} className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-[#e9edf3] px-3 py-2.5"><input type="checkbox" checked={escopos.includes(k)} onChange={(e) => setEscopos(e.target.checked ? [...escopos, k] : escopos.filter((x) => x !== k))} />{t}</label>)}
      </div>
      <p className="mb-2 mt-4 text-[12px] font-semibold text-[#0d2149]">Por quanto tempo</p>
      <div role="group" aria-label="Validade" className="flex rounded-[10px] border border-[#e9edf3] p-[3px]">{([["30", "30 dias"], ["90", "90 dias"], ["365", "1 ano"]] as const).map(([v, t]) => <button key={v} type="button" aria-pressed={validade === v} onClick={() => setValidade(v)} className={seg(validade === v)}>{t}</button>)}</div>
      {erro && <p role="alert" className="mt-3 rounded-[10px] bg-[#fde8ed] px-3 py-2 text-[#e11d48]">{erro}</p>}
      <div className="mt-5 flex gap-2">
        <button type="button" onClick={negar} className="h-[40px] flex-1 rounded-[10px] border border-[#e9edf3] font-medium text-[#64748b]">Não permitir</button>
        <button type="button" onClick={autorizar} disabled={enviando || !escopos.length} className="h-[40px] flex-1 rounded-[10px] bg-[#0d2149] font-semibold text-white disabled:opacity-50">{enviando ? "Conectando…" : "Permitir"}</button>
      </div>
      <p className="mt-4 text-[11.5px] text-[#94a3b8]">Você pode desconectar quando quiser em Configurações › Integrações. Cada uso fica na auditoria. Se você já tinha outra IA conectada, ela é desconectada.</p>
    </>
  );
}
