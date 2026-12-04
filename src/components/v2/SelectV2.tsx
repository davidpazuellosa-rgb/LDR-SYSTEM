"use client";

// Lista suspensa no visual SASI (no lugar do <select> do navegador): botão com a opção escolhida
// e uma lista que abre por baixo, presa à tela (não é cortada) e que vira para cima perto da borda.
// Teclado: Enter/Espaço/↓ abrem, ↑ ↓ andam, Enter escolhe, Esc fecha.
import { useEffect, useId, useRef, useState } from "react";

export type OpcaoV2 = { valor: string; rotulo: string };

export default function SelectV2({
  valor,
  opcoes,
  aoMudar,
  rotulo,
  largura = 220,
}: {
  valor: string;
  opcoes: OpcaoV2[];
  aoMudar: (v: string) => void;
  rotulo: string;
  largura?: number;
}) {
  const id = useId();
  const botao = useRef<HTMLButtonElement>(null);
  const [aberto, setAberto] = useState(false);
  const [foco, setFoco] = useState(0);
  const [pos, setPos] = useState<{ x: number; y: number; cima: boolean; w: number }>({ x: 0, y: 0, cima: false, w: largura });
  const atual = opcoes.find((o) => o.valor === valor);

  function abrir() {
    const r = botao.current?.getBoundingClientRect();
    if (!r) return;
    const alturaLista = Math.min(280, opcoes.length * 36 + 12);
    const cima = r.bottom + alturaLista + 8 > window.innerHeight && r.top > alturaLista + 8;
    setPos({ x: Math.min(r.left, window.innerWidth - r.width - 8), y: cima ? r.top - 6 : r.bottom + 6, cima, w: r.width });
    setFoco(Math.max(0, opcoes.findIndex((o) => o.valor === valor)));
    setAberto(true);
  }
  function escolher(i: number) {
    const o = opcoes[i];
    if (o) aoMudar(o.valor);
    setAberto(false);
    botao.current?.focus();
  }

  useEffect(() => {
    if (!aberto) return;
    const fechar = () => setAberto(false);
    const fora = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest?.(`[data-select-v2="${id}"]`)) fechar(); };
    document.addEventListener("mousedown", fora);
    window.addEventListener("resize", fechar);
    window.addEventListener("scroll", fechar, true);
    return () => { document.removeEventListener("mousedown", fora); window.removeEventListener("resize", fechar); window.removeEventListener("scroll", fechar, true); };
  }, [aberto, id]);

  function teclas(e: React.KeyboardEvent) {
    if (!aberto) {
      if (["Enter", " ", "ArrowDown"].includes(e.key)) { e.preventDefault(); abrir(); }
      return;
    }
    if (e.key === "Escape") { e.preventDefault(); setAberto(false); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setFoco((f) => Math.min(f + 1, opcoes.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setFoco((f) => Math.max(f - 1, 0)); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); escolher(foco); }
  }

  return (
    <span data-select-v2={id} className="inline-block" style={{ width: largura }}>
      <button
        ref={botao}
        type="button"
        role="combobox"
        aria-label={rotulo}
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-controls={`${id}-lista`}
        onClick={() => (aberto ? setAberto(false) : abrir())}
        onKeyDown={teclas}
        className="flex h-[38px] w-full items-center gap-2 rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] px-3 text-left text-[var(--v2-texto)] hover:border-[var(--v2-fraco)] focus:border-[var(--v2-pri)] focus:outline-none"
      >
        <span className="min-w-0 flex-1 truncate">{atual?.rotulo ?? "Escolha…"}</span>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="text-[var(--v2-fraco)]"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {aberto && (
        <ul
          id={`${id}-lista`}
          role="listbox"
          aria-label={rotulo}
          className="fixed z-[70] max-h-[280px] overflow-y-auto rounded-[12px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-1.5 shadow-lg"
          style={{ left: pos.x, top: pos.cima ? undefined : pos.y, bottom: pos.cima ? window.innerHeight - pos.y : undefined, width: pos.w }}
        >
          {opcoes.map((o, i) => (
            <li
              key={o.valor}
              role="option"
              aria-selected={o.valor === valor}
              onMouseEnter={() => setFoco(i)}
              onMouseDown={(e) => { e.preventDefault(); escolher(i); }}
              className={`flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 ${i === foco ? "bg-[var(--v2-pri-suave)]" : ""} ${o.valor === valor ? "font-semibold text-[var(--v2-tinta)]" : "text-[var(--v2-texto)]"}`}
            >
              <span className="min-w-0 flex-1 truncate">{o.rotulo}</span>
              {o.valor === valor && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}
