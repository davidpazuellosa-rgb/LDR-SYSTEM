import { redirect } from "next/navigation";

// A auditoria agora vive em Configurações → aba "Auditoria".
export default function AuditoriaPage() {
  redirect("/configuracoes?aba=auditoria");
}
