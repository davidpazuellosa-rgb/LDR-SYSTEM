import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { usaV2, inicioDe } from "@/lib/v2";

export const dynamic = "force-dynamic";

export default async function Home() {
  // A raiz manda cada pessoa para a sua versão: V2 se o administrador ligou, senão o dashboard
  // da V1 (o middleware cuida do login).
  const session = await auth();
  const id = (session?.user as { id?: string } | undefined)?.id;
  redirect(inicioDe(await usaV2(id)));
}
