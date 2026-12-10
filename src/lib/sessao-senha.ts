// Ligação da sessão com a senha: o token de login guarda uma "impressão" do hash da senha. Se a
// senha mudar (redefinição, novo convite), a impressão do banco deixa de bater e a sessão antiga
// é encerrada. Tokens antigos (sem impressão) seguem valendo até expirar.
import { createHash } from "node:crypto";
export const impressaoDaSenha = (passwordHash: string) => createHash("sha256").update(passwordHash).digest("hex").slice(0, 16);
