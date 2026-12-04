"use client";

// Dica instantânea da V2: aparece na hora ao passar o mouse ou focar com o teclado (sem o atraso
// do title do navegador). Posição fixa na tela, então não é cortada por menus com rolagem.
import { useRef, useState } from "react";

export default function Dica({ texto, lado = "direita", children }: { texto: string; lado?: "direita" | "baixo"; children: React.ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const mostrar = () => {
    // O invólucro não tem caixa própria (display: contents): mede o elemento de dentro.
    const r = ref.current?.firstElementChild?.getBoundingClientRect();
    if (!r) return;
    setPos(lado === "direita" ? { x: r.right + 10, y: r.top + r.height / 2 } : { x: r.left + r.width / 2, y: r.bottom + 8 });
  };
  const esconder = () => setPos(null);
  return (
    <span ref={ref} className="contents" onMouseEnter={mostrar} onMouseLeave={esconder} onFocus={mostrar} onBlur={esconder}>
      {children}
      {pos && (
        <span
          role="tooltip"
          className="pointer-events-none fixed z-[70] whitespace-nowrap rounded-lg bg-[var(--v2-tinta)] px-2.5 py-1.5 text-xs font-medium text-[var(--v2-sup)] shadow-lg"
          style={lado === "direita" ? { left: pos.x, top: pos.y, transform: "translateY(-50%)" } : { left: pos.x, top: pos.y, transform: "translateX(-50%)" }}
        >
          {texto}
        </span>
      )}
    </span>
  );
}
