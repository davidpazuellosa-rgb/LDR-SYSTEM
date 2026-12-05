"use client";

// Notas da linha ativa da planilha (V2): botão fixo no canto que abre um painel com as notas da
// linha onde está o cursor. "@" abre a lista de pessoas; quem é marcado recebe um aviso no sino.
import { useCallback, useEffect, useRef, useState } from "react";
import { apiPath } from "@/lib/path";
import { useToast } from "@/components/Toast";

type Nota = { id: string; autorId: string; autorNome: string; texto: string; criadoEm: string };
type Pessoa = { id: string; nome: string };

export default function NotasLinha({ meId, semBotao = false }: { meId: string; semBotao?: boolean }) {
  const toast = useToast();
  const [linha, setLinha] = useState<{ contactId: string; cidade: string } | null>(null);
  const [aberto, setAberto] = useState(false);
  const [notas, setNotas] = useState<Nota[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [texto, setTexto] = useState("");
  const [busca, setBusca] = useState<string | null>(null); // texto depois do @, enquanto escolhe
  const [enviando, setEnviando] = useState(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  // "Confirmar linha": a pessoa conferiu os dados; conta como linha atualizada nas metas por área.
  const [revisada, setRevisada] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);

  useEffect(() => {
    const ouvir = (e: Event) => {
      const d = (e as CustomEvent<{ contactId: string | null; cidade: string }>).detail;
      setLinha(d?.contactId ? { contactId: d.contactId, cidade: d.cidade } : null);
    };
    const abrir = () => setAberto(true); // ícone de notas da linha (planilha da V2)
    window.addEventListener("planilha:linha-ativa", ouvir);
    window.addEventListener("planilha:abrir-notas", abrir);
    return () => { window.removeEventListener("planilha:linha-ativa", ouvir); window.removeEventListener("planilha:abrir-notas", abrir); };
  }, []);

  const carregar = useCallback(async (contactId: string) => {
    const r = await fetch(apiPath(`/api/v2/notas?contactId=${encodeURIComponent(contactId)}`)).catch(() => null);
    if (!r?.ok) return;
    const d = await r.json();
    setNotas(d.notas);
    setPessoas(d.pessoas);
  }, []);

  useEffect(() => {
    if (aberto && linha) carregar(linha.contactId);
  }, [aberto, linha, carregar]);

  const idAtivo = linha?.contactId ?? null;
  useEffect(() => {
    setRevisada(null);
    if (!idAtivo) return;
    const ctrl = new AbortController();
    fetch(apiPath(`/api/v2/revisao?contactId=${encodeURIComponent(idAtivo)}`), { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setRevisada(d?.revisadoEm ?? null))
      .catch(() => {});
    return () => ctrl.abort();
  }, [idAtivo]);

  async function confirmar() {
    if (!linha) return;
    setConfirmando(true);
    const r = await fetch(apiPath("/api/v2/revisao"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contactId: linha.contactId }) }).catch(() => null);
    setConfirmando(false);
    if (!r?.ok) { toast.error("Não foi possível confirmar a linha.", "Tente de novo."); return; }
    setRevisada((await r.json()).revisadoEm);
    toast.success("Linha confirmada.", `${linha.cidade || "A linha"} conta como atualizada.`);
  }

  function digitar(v: string) {
    setTexto(v);
    const ate = v.slice(0, campo.current?.selectionStart ?? v.length);
    const m = ate.match(/@([^\s@]{0,30})$/);
    setBusca(m ? m[1] : null);
  }
  function mencionar(p: Pessoa) {
    const pos = campo.current?.selectionStart ?? texto.length;
    const antes = texto.slice(0, pos).replace(/@([^\s@]{0,30})$/, `@${p.nome} `);
    setTexto(antes + texto.slice(pos));
    setBusca(null);
    requestAnimationFrame(() => campo.current?.focus());
  }
  async function enviar() {
    if (!linha || !texto.trim()) return;
    setEnviando(true);
    const r = await fetch(apiPath("/api/v2/notas"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contactId: linha.contactId, texto }) });
    const d = await r.json().catch(() => ({}));
    setEnviando(false);
    if (!r.ok) { toast.error("Não foi possível salvar a nota.", d.error || `Erro ${r.status}.`); return; }
    setNotas(d.notas);
    setTexto("");
  }
  async function apagar(id: string) {
    const r = await fetch(apiPath(`/api/v2/notas?id=${encodeURIComponent(id)}`), { method: "DELETE" });
    if (r.ok) setNotas((n) => n.filter((x) => x.id !== id));
  }

  const sugestoes = busca === null ? [] : pessoas.filter((p) => p.id !== meId && p.nome.toLowerCase().includes(busca.toLowerCase())).slice(0, 6);

  return (
    <>
      {linha && (
        <button
          type="button"
          onClick={confirmar}
          disabled={confirmando}
          className={`fixed ${semBotao ? "bottom-[60px] right-7" : "bottom-5 right-[232px]"} z-40 inline-flex h-10 items-center gap-2 rounded-full border px-4 font-semibold shadow-lg disabled:opacity-50 ${revisada ? "border-[var(--v2-verde)] bg-[var(--v2-verde-suave)] text-[var(--v2-verde)]" : "border-[var(--v2-linha)] bg-[var(--v2-sup)] text-[var(--v2-tinta)] hover:bg-[var(--v2-hover)]"}`}
          title={revisada ? `Confirmada em ${new Date(revisada).toLocaleDateString("pt-BR")}. Clique para confirmar de novo.` : "Conferi os dados desta linha"}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
          {revisada ? `Revisada em ${new Date(revisada).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}` : "Confirmar linha"}
        </button>
      )}
      {!semBotao && <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        className="fixed bottom-5 right-20 z-40 inline-flex h-10 items-center gap-2 rounded-full border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-4 font-semibold text-[var(--v2-tinta)] shadow-lg hover:bg-[var(--v2-hover)]"
        title={linha ? `Notas da linha ${linha.cidade}` : "Clique numa célula para ver as notas da linha"}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 4h14v12l-4 4H5z" /><path d="M15 20v-4h4M8 9h8M8 13h5" /></svg>
        Notas{aberto && linha ? ` · ${linha.cidade || "linha"}` : ""}
      </button>}
      {aberto && (
        <section aria-label="Notas da linha" className={`fixed ${semBotao ? "bottom-[110px]" : "bottom-[72px]"} right-5 z-40 flex max-h-[min(520px,70vh)] w-[min(380px,92vw)] flex-col rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] shadow-2xl`}>
          <header className="flex items-center gap-2 border-b border-[var(--v2-linha)] px-4 py-3">
            <h2 className="flex-1 truncate font-semibold text-[var(--v2-tinta)]">{linha ? `Notas · ${linha.cidade || "linha sem cidade"}` : "Notas"}</h2>
            <button type="button" onClick={() => setAberto(false)} aria-label="Fechar notas" className="grid h-8 w-8 place-items-center rounded-lg text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)]">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </header>
          {!linha ? (
            <p className="px-4 py-8 text-center text-[var(--v2-fraco)]">Clique numa célula da planilha para ver e escrever as notas daquela linha.</p>
          ) : (
            <>
              <div className="flex-1 overflow-y-auto px-4 py-2">
                {notas.length === 0 && <p className="py-6 text-center text-[var(--v2-fraco)]">Nenhuma nota nesta linha ainda.</p>}
                {notas.map((n) => (
                  <article key={n.id} className="border-b border-[var(--v2-linha)] py-2.5 last:border-0">
                    <div className="flex items-center gap-2 text-xs text-[var(--v2-fraco)]">
                      <b className="font-semibold text-[var(--v2-tinta)]">{n.autorNome}</b>
                      {new Date(n.criadoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                      <span className="flex-1" />
                      {n.autorId === meId && <button type="button" onClick={() => apagar(n.id)} className="text-[var(--v2-fraco)] hover:text-[var(--v2-vermelho)]">Apagar</button>}
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-[var(--v2-texto)]">{n.texto}</p>
                  </article>
                ))}
              </div>
              <div className="relative border-t border-[var(--v2-linha)] p-3">
                {sugestoes.length > 0 && (
                  <ul role="listbox" aria-label="Mencionar pessoa" className="absolute bottom-full left-3 right-3 mb-1 rounded-xl border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-1 shadow-lg">
                    {sugestoes.map((p) => (
                      <li key={p.id} role="option" aria-selected="false" onMouseDown={(e) => { e.preventDefault(); mencionar(p); }} className="cursor-pointer rounded-lg px-2.5 py-1.5 text-[var(--v2-texto)] hover:bg-[var(--v2-pri-suave)]">@{p.nome}</li>
                    ))}
                  </ul>
                )}
                <textarea
                  ref={campo}
                  value={texto}
                  onChange={(e) => digitar(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); enviar(); } if (e.key === "Escape") setBusca(null); }}
                  rows={3}
                  maxLength={1000}
                  placeholder="Escreva uma nota. Use @ para marcar alguém."
                  aria-label="Nova nota"
                  className="w-full resize-none rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3 py-2 text-[var(--v2-texto)] outline-none focus:border-[var(--v2-pri)]"
                />
                <div className="mt-2 flex items-center gap-2">
                  <small className="flex-1 text-[11px] text-[var(--v2-fraco)]">Ctrl+Enter salva · quem for marcado recebe um aviso</small>
                  <button type="button" disabled={enviando || !texto.trim()} onClick={enviar} className="h-9 rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)] disabled:opacity-40">
                    {enviando ? "Salvando…" : "Salvar nota"}
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      )}
    </>
  );
}
