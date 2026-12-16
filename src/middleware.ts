import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

const locales = ["fr", "en"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // -----------------------------------------------------------------------
  // Espace admin : le middleware est l'unique endroit qui rafraîchit la
  // session Supabase. Les Server Components ne font que lire les cookies
  // déjà mis à jour pour éviter la race condition "refresh_token_already_used".
  // -----------------------------------------------------------------------
  if (pathname.startsWith("/admin")) {
    if (pathname === "/admin/login") {
      return NextResponse.next();
    }

    // On crée la réponse; setAll l'enrichit avec les nouveaux cookies de session
    // si le token a été rafraîchi. req est NextRequest — il expose bien .cookies.
    let res = NextResponse.next({ request: req });

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll: () => req.cookies.getAll(),
          setAll(list) {
            // Propager les nouveaux tokens vers la requête et la réponse.
            list.forEach(({ name, value }) => req.cookies.set(name, value));
            res = NextResponse.next({ request: req });
            list.forEach(({ name, value, options }) =>
              res.cookies.set(name, value, options),
            );
          },
        },
      },
    );

    // 1. Lire la session locale depuis les cookies (aucun appel réseau)
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    const session = sessionData?.session;

    if (!session || sessionError) {
      const redirectRes = NextResponse.redirect(new URL("/admin/login", req.url));
      req.cookies.getAll().forEach((c) => {
        if (c.name.startsWith("sb-")) {
          redirectRes.cookies.set(c.name, "", { maxAge: 0, path: "/" });
        }
      });
      return redirectRes;
    }

    // 2. Rafraîchir ICI, jamais dans un Server Component (qui ne peut pas écrire les cookies :
    //    le nouveau refresh token serait perdu et Supabase fermerait la session).
    //    supabase-js rafraîchit de lui-même quand il reste moins de 90 s : on prend une marge plus large.
    const now = Math.floor(Date.now() / 1000);
    const expiresAt = session.expires_at ?? 0;
    if (expiresAt - now > 120) return res;

    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userData?.user) return res;
      // Session définitivement invalide (jeton révoqué, utilisateur supprimé) : retour à la connexion.
      // Panne réseau ou erreur serveur passagère : on NE déconnecte PAS, la page réessaiera.
      const status = (userError as { status?: number } | null)?.status;
      const definitive = userError && (userError.name === "AuthSessionMissingError" || status === 400 || status === 401 || status === 403);
      if (!definitive) return res;
    } catch {
      return res;
    }
    const redirectRes = NextResponse.redirect(new URL("/admin/login", req.url));
    req.cookies.getAll().forEach((c) => {
      if (c.name.startsWith("sb-")) redirectRes.cookies.set(c.name, "", { maxAge: 0, path: "/" });
    });
    return redirectRes;
  }

  // Site public : redirection vers la langue préférée.
  if (locales.some((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`))) {
    return NextResponse.next();
  }

  const accept = req.headers.get("accept-language")?.toLowerCase() ?? "";
  const locale = accept.startsWith("en") ? "en" : "fr";
  const url = req.nextUrl.clone();
  url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!api|_next|.*\\..*).*)",],
};
