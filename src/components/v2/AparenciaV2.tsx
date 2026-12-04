"use client";

// Aparência por pessoa (V2): foto redonda com zoom e ajuste, cor das iniciais, cor de destaque,
// tema, tamanho do texto e densidade. Cada escolha salva na hora e vale só para a própria pessoa.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { apiPath } from "@/lib/path";
import { useToast } from "@/components/Toast";
import Avatar from "@/components/v2/Avatar";
import type { Preferencias } from "@/lib/v2-aparencia";

const ACENTOS: [string, string, string][] = [
  ["sasi", "SASI", "#0d2149"], ["azul", "Azul", "#2563eb"], ["roxo", "Roxo", "#7c3aed"], ["teal", "Verde-azulado", "#0f766e"],
  ["vinho", "Vinho", "#9f1239"], ["laranja", "Laranja", "#c2410c"], ["grafite", "Grafite", "#334155"],
];
const CORES = ["#0d2149", "#2563eb", "#7c3aed", "#0f766e", "#9f1239", "#c2410c", "#334155", "#0ea5e9"];
const painel = "rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-5";
const titulo = "mb-3 font-semibold text-[var(--v2-tinta)]";
const rotulo = "mb-1.5 block text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[var(--v2-fraco)]";

function Segmento<T extends string>({ valor, opcoes, aoMudar, rotulo: r }: { valor: T; opcoes: [T, string][]; aoMudar: (v: T) => void; rotulo: string }) {
  return (
    <div role="group" aria-label={r} className="inline-flex rounded-[10px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-[3px]">
      {opcoes.map(([v, t]) => (
        <button key={v} type="button" aria-pressed={valor === v} onClick={() => aoMudar(v)}
          className={`h-8 rounded-lg px-3.5 font-medium ${valor === v ? "bg-[var(--v2-pri)] text-[var(--v2-pri-txt)]" : "text-[var(--v2-mudo)] hover:text-[var(--v2-tinta)]"}`}>
          {t}
        </button>
      ))}
    </div>
  );
}

export default function AparenciaV2({ inicial, userId, nome }: { inicial: Preferencias; userId: string; nome: string }) {
  const router = useRouter();
  const toast = useToast();
  const [p, setP] = useState(inicial);
  const [enviando, setEnviando] = useState(false);
  const [escuro, setEscuro] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);
  const arrasto = useRef<{ x: number; y: number; fx: number; fy: number } | null>(null);
  const salvarDepois = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { setEscuro(document.documentElement.classList.contains("dark")); }, []);

  async function salvar(parte: Partial<Preferencias>, recarregar = true) {
    setP((v) => ({ ...v, ...parte }));
    const r = await fetch(apiPath("/api/v2/preferencias"), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parte) });
    if (!r.ok) toast.error("Não foi possível salvar.", `Erro ${r.status}.`);
    else if (recarregar) router.refresh(); // a casca aplica cor, texto e densidade
  }
  function salvarAjuste(parte: Partial<Preferencias>) {
    setP((v) => ({ ...v, ...parte }));
    if (salvarDepois.current) clearTimeout(salvarDepois.current);
    salvarDepois.current = setTimeout(() => salvar(parte, true), 400);
  }

  async function enviarFoto(f: File) {
    if (!/^image\//.test(f.type)) { toast.error("Escolha uma imagem.", "JPG, PNG ou WEBP."); return; }
    if (f.size > 5 * 1024 * 1024) { toast.error("Imagem grande demais.", "Até 5 MB."); return; }
    setEnviando(true);
    const fd = new FormData();
    fd.append("foto", f);
    const r = await fetch(apiPath("/api/v2/foto"), { method: "POST", body: fd });
    const d = await r.json().catch(() => ({}));
    setEnviando(false);
    if (!r.ok) { toast.error("Não foi possível enviar a foto.", d.error || `Erro ${r.status}.`); return; }
    setP(d);
    toast.success("Foto adicionada.", "Ajuste o zoom e arraste para centralizar.");
    router.refresh();
  }
  async function tirarFoto() {
    const r = await fetch(apiPath("/api/v2/foto"), { method: "DELETE" });
    if (r.ok) { setP(await r.json()); toast.success("Foto removida.", "Voltam as iniciais."); router.refresh(); }
  }
  function tema(v: boolean) {
    setEscuro(v);
    document.documentElement.classList.toggle("dark", v);
    try { localStorage.setItem("tema", v ? "escuro" : "claro"); } catch {}
  }

  const a = { userId, nome, ...p };
  return (
    <div className="mx-auto grid max-w-[980px] gap-3.5">
      <div className="grid gap-3.5 lg:grid-cols-2">
        <section className={painel} aria-labelledby="ap-foto">
          <h2 id="ap-foto" className={titulo}>Foto de perfil</h2>
          <div className="flex items-center gap-5">
            <div
              className={p.foto ? "cursor-grab touch-none select-none active:cursor-grabbing" : ""}
              onPointerDown={(e) => { if (!p.foto) return; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); arrasto.current = { x: e.clientX, y: e.clientY, fx: p.fotoX, fy: p.fotoY }; }}
              onPointerMove={(e) => {
                const ini = arrasto.current;
                if (!ini) return;
                setP((v) => ({ ...v, fotoX: Math.round(Math.max(0, Math.min(100, ini.fx - (e.clientX - ini.x) / 1.6))), fotoY: Math.round(Math.max(0, Math.min(100, ini.fy - (e.clientY - ini.y) / 1.6))) }));
              }}
              onPointerUp={() => { if (arrasto.current) { arrasto.current = null; salvar({ fotoX: p.fotoX, fotoY: p.fotoY }); } }}
              title={p.foto ? "Arraste para centralizar" : undefined}
            >
              <Avatar a={a} tamanho={120} className="ring-4 ring-[var(--v2-sup)] outline outline-1 outline-[var(--v2-linha)]" />
            </div>
            <div className="grid min-w-0 flex-1 gap-3">
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={enviando} onClick={() => arquivo.current?.click()} className="inline-flex h-[38px] items-center gap-2 rounded-[10px] bg-[var(--v2-pri)] px-3.5 font-semibold text-[var(--v2-pri-txt)] disabled:opacity-50">
                  {enviando ? "Enviando…" : p.foto ? "Trocar foto" : "Escolher foto"}
                </button>
                {p.foto && <button type="button" onClick={tirarFoto} className="h-[38px] rounded-[10px] border border-[var(--v2-linha)] px-3.5 font-medium text-[var(--v2-mudo)] hover:text-[var(--v2-vermelho)]">Remover</button>}
                <input ref={arquivo} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) enviarFoto(f); }} />
              </div>
              {p.foto ? (
                <label className="flex items-center gap-2.5 text-[var(--v2-mudo)]">
                  <span className="text-xs">Zoom</span>
                  <input type="range" min={100} max={300} value={p.fotoZoom} onChange={(e) => salvarAjuste({ fotoZoom: Number(e.target.value) })} aria-label="Zoom da foto" className="flex-1 accent-[var(--v2-pri)]" />
                  <span className="w-10 text-xs tabular-nums">{p.fotoZoom}%</span>
                </label>
              ) : (
                <div>
                  <span className={rotulo}>Cor das iniciais</span>
                  <div className="flex flex-wrap gap-2">
                    {CORES.map((c) => (
                      <button key={c} type="button" aria-label={`Cor ${c}`} aria-pressed={(p.corIniciais || CORES[0]) === c} onClick={() => salvar({ corIniciais: c })}
                        className={`h-[26px] w-[26px] rounded-full ${(p.corIniciais || CORES[0]) === c ? "ring-2 ring-[var(--v2-tinta)] ring-offset-2 ring-offset-[var(--v2-sup)]" : ""}`} style={{ background: c }} />
                    ))}
                  </div>
                </div>
              )}
              {p.foto && <small className="text-xs text-[var(--v2-fraco)]">Arraste a foto dentro do círculo para centralizar.</small>}
            </div>
          </div>
        </section>

        <section className={painel} aria-labelledby="ap-cor">
          <h2 id="ap-cor" className={titulo}>Cor de destaque</h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(118px,1fr))] gap-2">
            {ACENTOS.map(([k, t, c]) => (
              <button key={k} type="button" aria-pressed={p.acento === k} onClick={() => salvar({ acento: k })}
                className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-[12.5px] font-medium text-[var(--v2-tinta)] ${p.acento === k ? "border-[var(--v2-pri)] shadow-[inset_0_0_0_1px_var(--v2-pri)]" : "border-[var(--v2-linha)] hover:border-[var(--v2-fraco)]"}`}>
                <span className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full text-white" style={{ background: c }}>
                  {p.acento === k && <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
                </span>
                {t}
              </button>
            ))}
          </div>
        </section>
      </div>

      <section className={painel} aria-labelledby="ap-tela">
        <h2 id="ap-tela" className={titulo}>Tema, texto e espaçamento</h2>
        {([
          ["Tema", "Vale para este computador", <Segmento key="t" rotulo="Tema" valor={escuro ? "escuro" : "claro"} opcoes={[["claro", "Claro"], ["escuro", "Escuro"]]} aoMudar={(v) => tema(v === "escuro")} />],
          ["Tamanho do texto", "Vale para todo o sistema", <Segmento key="x" rotulo="Tamanho do texto" valor={p.texto} opcoes={[["p", "Menor"], ["m", "Padrão"], ["g", "Maior"]]} aoMudar={(v) => salvar({ texto: v })} />],
          ["Densidade", "Espaço entre as linhas de listas e tabelas", <Segmento key="d" rotulo="Densidade" valor={p.densidade} opcoes={[["compacta", "Compacta"], ["padrao", "Padrão"], ["confortavel", "Confortável"]]} aoMudar={(v) => salvar({ densidade: v })} />],
        ] as [string, string, React.ReactNode][]).map(([t, d, c]) => (
          <div key={t} className="flex flex-wrap items-center gap-4 border-b border-[var(--v2-linha)] py-3 last:border-0">
            <div className="min-w-[200px] flex-1"><b className="block font-semibold text-[var(--v2-tinta)]">{t}</b><small className="text-[var(--v2-mudo)]">{d}</small></div>
            {c}
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-4 pt-3">
          <div className="min-w-[200px] flex-1"><b className="block font-semibold text-[var(--v2-tinta)]">Voltar ao padrão</b><small className="text-[var(--v2-mudo)]">Cor, texto e densidade (a foto fica)</small></div>
          <button type="button" onClick={() => salvar({ acento: "sasi", texto: "m", densidade: "padrao", corIniciais: null })} className="h-[38px] rounded-[10px] border border-[var(--v2-linha)] px-3.5 font-medium text-[var(--v2-mudo)] hover:text-[var(--v2-tinta)]">Restaurar</button>
        </div>
      </section>
      <p className="text-xs text-[var(--v2-fraco)]">Essas escolhas valem só para você. A foto aparece para a equipe onde o seu nome aparece.</p>
    </div>
  );
}
