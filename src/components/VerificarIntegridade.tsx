"use client";

import { useState } from "react";

type Resp = { ok: boolean; cadeia: { total: number; quebrouEmSeq: number | null; motivo: string | null; arquivosMensais?: number }; arquivos: { verificados: number; problemas: string[] } };

export default function VerificarIntegridade({ apiBase }: { apiBase: string }) {
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<Resp | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function verificar() {
    setBusy(true); setErro(null); setR(null);
    try {
      const res = await fetch(`${apiBase}/api/auditoria/verificar`, { method: "POST" });
      if (!res.ok) throw new Error(`Erro ${res.status}`);
      setR(await res.json());
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <button onClick={verificar} disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
        {busy ? "Verificando..." : "Verificar integridade"}
      </button>
      {erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Não foi possível verificar: {erro}</p>}
      {r && r.ok && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          ✓ Íntegra. {r.cadeia.total} registros no banco e {r.arquivos.verificados} arquivo(s) mensal(is) conferidos: nenhum foi alterado ou removido.
        </p>
      )}
      {r && !r.ok && (
        <div className="space-y-1 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          <p className="font-semibold">A cadeia NÃO fecha.</p>
          {r.cadeia.motivo && <p>Registro nº {r.cadeia.quebrouEmSeq}: {r.cadeia.motivo}</p>}
          {r.arquivos.problemas.map((p) => <p key={p}>{p}</p>)}
        </div>
      )}
    </div>
  );
}
