// Esqueleto que aparece NA HORA ao trocar de tela da V2, enquanto os dados da tela nova carregam.
export default function CarregandoV2() {
  const bloco = "rounded-[14px] bg-[var(--v2-hover)] v2-pulsa";
  return (
    <div role="status" aria-live="polite" aria-label="Carregando" className="mx-auto max-w-[1280px]">
      <div className={`${bloco} mb-4 h-[84px]`} />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className={`${bloco} h-[92px]`} />)}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
        <div className={`${bloco} h-[320px]`} />
        <div className={`${bloco} h-[320px]`} />
      </div>
      <span className="sr-only">Carregando…</span>
    </div>
  );
}
