"use client";

// Busca da barra da V2: lupa que abre um campo com lista suspensa; Ctrl/Cmd+K abre de qualquer tela.
// Páginas do menu respondem na hora; planilhas, cidades e pessoas chegam ~200 ms depois de a
// pessoa parar de digitar. ↑ ↓ escolhem, Enter abre, Esc fecha.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { avisarNavegacao } from "@/components/v2/ProgressoV2";
import { useRouter } from "next/navigation";
import { apiPath } from "@/lib/path";
import Icone from "@/components/v2/Icone";
import { menuDo } from "@/components/v2/nav";

type Achado = { chave: string; grupo: string; titulo: string; detalhe?: string; href: string };
type RespostaApi = {
  bases: { id: string; titulo: string; detalhe: string }[];
  cidades: { id: string; baseId: string; titulo: string; detalhe: string }[];
  pessoas: { id: string; titulo: string; detalhe: string }[];
};

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const ESPERA_MS = 200;

export default function BuscaV2({ admin }: { admin: boolean }) {
  const router = useRouter();
  const [aberta, setAberta] = useState(false);
  const [termo, setTermo] = useState("");
  const [api, setApi] = useState<RespostaApi | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [foco, setFoco] = useState(0);
  const campo = useRef<HTMLInputElement>(null);
  const caixa = useRef<HTMLDivElement>(null);

  const paginas = useMemo(() => menuDo(admin).flatMap((g) => g.itens.map((i) => ({ ...i, grupo: g.grupo }))), [admin]);

  const achados: Achado[] = useMemo(() => {
    const q = semAcento(termo.trim());
    const pg: Achado[] = paginas
      .filter((p) => !q || semAcento(p.titulo).includes(q))
      .slice(0, q ? 6 : 4)
      .map((p) => ({ chave: "pg:" + p.slug, grupo: "Páginas", titulo: p.titulo, detalhe: p.grupo, href: `/v2${p.slug ? "/" + p.slug : ""}` }));
    if (!q || !api) return pg;
    return [
      ...pg,
      ...api.bases.map((b) => ({ chave: "b:" + b.id, grupo: "Planilhas", titulo: b.titulo, detalhe: b.detalhe, href: `/bases/${b.id}` })),
      ...api.cidades.map((c) => ({ chave: "c:" + c.id, grupo: "Cidades", titulo: c.titulo, detalhe: c.detalhe, href: `/bases/${c.baseId}` })),
      ...api.pessoas.map((p) => ({ chave: "p:" + p.id, grupo: "Pessoas", titulo: p.titulo, detalhe: p.detalhe, href: "/usuarios" })),
    ];
  }, [termo, api, paginas]);

  const abrir = useCallback(() => {
    setAberta(true);
    setFoco(0);
    requestAnimationFrame(() => campo.current?.focus());
  }, []);
  const fechar = useCallback(() => {
    setAberta(false);
    setTermo("");
    setApi(null);
  }, []);

  // Ctrl/Cmd+K de qualquer lugar.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (aberta) fechar();
        else abrir();
      }
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [aberta, abrir, fechar]);

  // Clique fora fecha.
  useEffect(() => {
    if (!aberta) return;
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) fechar(); };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [aberta, fechar]);

  // Banco: só depois de a pessoa parar de digitar, e só a resposta do último termo vale.
  useEffect(() => {
    const q = termo.trim();
    if (q.length < 2) { setApi(null); setCarregando(false); return; }
    setCarregando(true);
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(apiPath(`/api/v2/busca?q=${encodeURIComponent(q)}`), { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: RespostaApi | null) => { if (d) setApi(d); })
        .catch(() => {})
        .finally(() => { if (!ctrl.signal.aborted) setCarregando(false); });
    }, ESPERA_MS);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [termo]);

  function ir(a: Achado | undefined) {
    if (!a) return;
    fechar();
    avisarNavegacao(a.href);
    router.push(a.href);
  }

  function teclas(e: React.KeyboardEvent) {
    if (e.key === "Escape") { e.preventDefault(); fechar(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setFoco((f) => Math.min(f + 1, achados.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setFoco((f) => Math.max(f - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); ir(achados[foco]); }
  }

  const grupos = achados.reduce<{ nome: string; itens: (Achado & { i: number })[] }[]>((acc, a, i) => {
    const g = acc.find((x) => x.nome === a.grupo) || (acc.push({ nome: a.grupo, itens: [] }), acc[acc.length - 1]);
    g.itens.push({ ...a, i });
    return acc;
  }, []);

  if (!aberta) {
    return (
      <button
        type="button"
        onClick={abrir}
        aria-label="Buscar (Ctrl+K)"
        title="Buscar (Ctrl+K)"
        className="grid h-9 w-9 place-items-center rounded-lg text-[var(--v2-mudo)] hover:bg-[var(--v2-hover)] hover:text-[var(--v2-tinta)]"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      </button>
    );
  }

  return (
    <div ref={caixa} className="relative w-[min(440px,60vw)]">
      <label className="flex h-9 items-center gap-2 rounded-[10px] border border-[var(--v2-pri)] bg-[var(--v2-sup)] px-3 text-[var(--v2-fraco)]">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input
          ref={campo}
          value={termo}
          onChange={(e) => { setTermo(e.target.value); setFoco(0); }}
          onKeyDown={teclas}
          role="combobox"
          aria-expanded="true"
          aria-controls="busca-v2-lista"
          aria-activedescendant={achados[foco] ? `busca-v2-${foco}` : undefined}
          aria-label="Buscar páginas, planilhas, cidades e pessoas"
          placeholder="Buscar páginas, planilhas, cidades…"
          className="min-w-0 flex-1 bg-transparent text-[13.5px] text-[var(--v2-texto)] outline-none placeholder:text-[var(--v2-fraco)]"
        />
        <kbd className="rounded border border-[var(--v2-linha)] px-1.5 text-[10.5px] text-[var(--v2-fraco)]">Esc</kbd>
      </label>
      <div id="busca-v2-lista" role="listbox" className="absolute left-0 right-0 top-11 z-50 max-h-[420px] overflow-y-auto rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-1.5 shadow-lg">
        {grupos.map((g) => (
          <div key={g.nome} className="mb-1">
            <div className="px-2.5 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--v2-fraco)]">{g.nome}</div>
            {g.itens.map((a) => (
              <button
                key={a.chave}
                id={`busca-v2-${a.i}`}
                type="button"
                role="option"
                aria-selected={a.i === foco}
                onMouseEnter={() => setFoco(a.i)}
                onClick={() => ir(a)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left ${a.i === foco ? "bg-[var(--v2-pri-suave)]" : ""}`}
              >
                <span className="min-w-0 flex-1">
                  <b className="block truncate font-semibold text-[var(--v2-tinta)]">{a.titulo}</b>
                  {a.detalhe && <span className="block truncate text-[11.5px] text-[var(--v2-fraco)]">{a.detalhe}</span>}
                </span>
                <Icone nome="seta" tamanho={14} />
              </button>
            ))}
          </div>
        ))}
        {termo.trim().length >= 2 && carregando && <div className="px-2.5 py-2 text-[12px] text-[var(--v2-fraco)]">Buscando planilhas, cidades e pessoas…</div>}
        {achados.length === 0 && !carregando && <div className="px-2.5 py-3 text-center text-[var(--v2-fraco)]">Nada encontrado para “{termo}”.</div>}
      </div>
    </div>
  );
}
