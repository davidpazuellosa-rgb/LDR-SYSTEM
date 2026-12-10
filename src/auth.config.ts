import type { NextAuthConfig } from "next-auth";

// Em produção (HTTPS) o app roda DENTRO de um iframe de OUTRO domínio (embarcado no
// sistema de monitoramento). O cookie de sessão padrão (SameSite=Lax) é tratado como
// "cookie de terceiro" e bloqueado nesse contexto, então o login não fixa a sessão.
// Solução: SameSite=None + Secure + Partitioned (CHIPS) — mecanismo moderno e sancionado
// para cookies em iframe cross-domínio. Em dev (localhost http) mantém o padrão do
// NextAuth (Lax, sem Secure), senão o login local quebraria.
const useSecure = process.env.NODE_ENV === "production";
const embedded = { httpOnly: true, sameSite: "none", path: "/", secure: true, partitioned: true } as const;
const embeddedCookies = useSecure
  ? ({
      sessionToken: { name: "__Secure-authjs.session-token", options: embedded },
      callbackUrl: { name: "__Secure-authjs.callback-url", options: embedded },
      csrfToken: { name: "__Host-authjs.csrf-token", options: embedded },
    } as NextAuthConfig["cookies"])
  : undefined;

// Onde moram as rotas do NextAuth. Quando o app é publicado em SUBCAMINHO (nginx do
// VPS da SASI, ex.: https://.../e-ldr), elas passam a viver em "<subcaminho>/api/auth".
// Sem dizer isso ao NextAuth, ele continua procurando em "/api/auth" e responde
// 400 "Bad request." em TODO o fluxo de login (csrf, providers, session, signin).
// Derivar de NEXT_PUBLIC_BASE_PATH faz valer nos dois cenários: na Vercel a variável
// é vazia e o resultado é "/api/auth" (o padrão de sempre).
const subcaminho = process.env.NEXT_PUBLIC_BASE_PATH || "";
const authBasePath = `${subcaminho}/api/auth`;

// Configuração "leve" (sem banco) — usada também pelo middleware (edge).
export const authConfig = {
  trustHost: true,
  basePath: authBasePath,
  // Os REDIRECIONAMENTOS também precisam do subcaminho. O NextAuth monta estas URLs
  // a partir da origem (https://dominio) + este caminho — ele não reaplica o basePath
  // do Next sozinho. Sem o prefixo, o login joga a pessoa em "/login" (fora do app).
  pages: { signIn: `${subcaminho}/login` },
  session: { strategy: "jwt", maxAge: 7 * 24 * 60 * 60 }, // 7 dias (e renova enquanto a pessoa usa)
  cookies: embeddedCookies,
  providers: [], // o provider real (com banco) fica no auth.ts
  callbacks: {
    authorized({ auth, request }) {
      const { nextUrl } = request;
      const isLoggedIn = !!auth?.user;
      const path = nextUrl.pathname;
      const isLoginPage = path.includes("/login");
      // Páginas públicas: quem foi convidado define a senha, e quem esqueceu a senha
      // pede/usa o link de recuperação — as duas acontecem sem login.
      const isConvitePage = path.includes("/definir-senha") || path.includes("/recuperar-senha") || path.includes("/conta-desativada");

      if (isLoginPage) {
        // Já logado tentando ver o login -> manda para a raiz, que escolhe V1 ou V2.
        // O subcaminho entra na mão: no middleware, `nextUrl.pathname` vem SEM o
        // basePath, e o Response.redirect não o reaplica.
        if (isLoggedIn) return Response.redirect(new URL(`${subcaminho}/`, nextUrl));
        return true;
      }
      if (isConvitePage) return true;
      // Quem está usando a V2 (cookie v2_modo=1, posto pela casca da V2) e segue um link de dentro de
      // uma tela reaproveitada da V1 (planilha, Bases, Correções) continua na V2. O layout da V2 ainda
      // confere se a pessoa está liberada; a V1 apaga o cookie de quem não está.
      if (isLoggedIn && request.cookies.get("v2_modo")?.value === "1" && /^\/(bases|correcoes)(\/|$)/.test(path)) {
        return Response.redirect(new URL(`${subcaminho}/v2${path}${nextUrl.search}`, nextUrl));
      }
      // Qualquer outra página exige login
      return isLoggedIn;
    },
    jwt({ token, user }) {
      if (user) {
        // guarda id e papel no token
        // @ts-expect-error campos custom
        token.role = user.role;
        token.id = user.id;
        // @ts-expect-error campos custom
        token.pv = user.pv;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        // @ts-expect-error campos custom
        session.user.role = token.role;
        // @ts-expect-error campos custom
        session.user.id = token.id;
        // @ts-expect-error campos custom
        session.user.pv = token.pv;
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
