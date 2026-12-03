"use client";

import { REGIOES_BRASIL } from "@/lib/completude";
import { UFS_BRASIL } from "@/lib/uf";

export type PartidaTipo = "branco" | "estadual" | "municipal";

// "Começar com": planilha em branco, com os estados ou com as cidades já na lista.
// `regiaoFixa`: na planilha de uma região a escolha de região/estado some (vale a região dela).
export default function PontoDePartida({
  partida, onPartida, regioes, onRegioes, ufs, onUfs, regiaoFixa,
}: {
  partida: PartidaTipo; onPartida: (p: PartidaTipo) => void;
  regioes: string[]; onRegioes: (r: string[]) => void;
  ufs: string[]; onUfs: (u: string[]) => void;
  regiaoFixa?: string;
}) {
  const alterna = (lista: string[], v: string) => (lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);
  const chip = (on: boolean) => `rounded-full border px-3 py-1 text-xs font-medium transition ${on ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"}`;
  const opcoes: { v: PartidaTipo; titulo: string; texto: string }[] = [
    { v: "branco", titulo: "Em branco", texto: "Importe ou cadastre os contatos depois." },
    { v: "estadual", titulo: regiaoFixa ? `Estadual · ${regiaoFixa}` : "Estadual", texto: regiaoFixa ? "Os estados da região, um por linha." : "Os 27 estados, um por linha (sigla e nome)." },
    { v: "municipal", titulo: regiaoFixa ? `Municipal · ${regiaoFixa}` : "Municipal", texto: regiaoFixa ? "Todas as cidades da região, já na lista." : "As cidades já na lista (lista oficial do IBGE)." },
  ];
  return (
    <div className="space-y-3">
      <p className="text-sm font-medium text-slate-700">Começar com</p>
      <div className="space-y-2">
        {opcoes.map((o) => (
          <label key={o.v} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${partida === o.v ? "border-indigo-500 bg-indigo-50" : "border-slate-200 hover:bg-slate-50"}`}>
            <input type="radio" name="partida" checked={partida === o.v} onChange={() => onPartida(o.v)} className="mt-1" />
            <span><span className="block text-sm font-semibold text-slate-800">{o.titulo}</span><span className="block text-xs text-slate-500">{o.texto}</span></span>
          </label>
        ))}
      </div>
      {!regiaoFixa && partida !== "branco" && (
        <div className="space-y-2 rounded-lg bg-slate-50 p-3">
          <p className="text-xs text-slate-500">
            {partida === "municipal" ? "Escolha as regiões e/ou estados (obrigatório)." : "Opcional: marque para limitar. Sem marcar, entram os 27 estados."}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {REGIOES_BRASIL.map((r) => <button type="button" key={r} onClick={() => onRegioes(alterna(regioes, r))} className={chip(regioes.includes(r))}>{r}</button>)}
            <button type="button" onClick={() => onRegioes(regioes.length === REGIOES_BRASIL.length ? [] : [...REGIOES_BRASIL])} className="px-2 text-xs text-indigo-600 hover:underline">
              {regioes.length === REGIOES_BRASIL.length ? "Limpar regiões" : "Todas as regiões"}
            </button>
          </div>
          <div className="flex flex-wrap gap-1">
            {UFS_BRASIL.map((u) => <button type="button" key={u} onClick={() => onUfs(alterna(ufs, u))} className={chip(ufs.includes(u))}>{u}</button>)}
          </div>
        </div>
      )}
    </div>
  );
}
