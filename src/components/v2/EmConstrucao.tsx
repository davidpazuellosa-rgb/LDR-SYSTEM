import Link from "next/link";
import Icone from "@/components/v2/Icone";
import type { ItemV2 } from "@/components/v2/nav";

// Tela da V2 que ainda não foi construída: diz isso em uma linha e leva para a mesma tela na V1.
export default function EmConstrucao({ item }: { item: ItemV2 | null }) {
  return (
    <section className="mx-auto mt-10 max-w-xl rounded-[14px] border border-[var(--v2-linha)] bg-[var(--v2-sup)] p-6 text-center">
      <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-xl bg-[var(--v2-pri-suave)] text-[var(--v2-tinta)]">
        <Icone nome={item?.icone || "casa"} tamanho={22} />
      </span>
      <h2 className="text-[16px] font-semibold text-[var(--v2-tinta)]">{item ? item.titulo : "Página não encontrada"} na V2 ainda está sendo construída</h2>
      <p className="mt-1.5 text-[var(--v2-mudo)]">Enquanto isso, a mesma tela continua funcionando na V1, com os mesmos dados.</p>
      <Link
        href={item?.v1 || "/dashboard"}
        className="mt-5 inline-flex items-center gap-2 rounded-[10px] bg-[var(--v2-pri)] px-4 py-2.5 font-semibold text-[var(--v2-pri-txt)] hover:opacity-90"
      >
        Abrir na V1<Icone nome="seta" tamanho={16} />
      </Link>
    </section>
  );
}
