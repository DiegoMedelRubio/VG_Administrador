import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config";

// Rutas que no requieren sesión de administrador.
const PUBLIC_PREFIXES = ["/login", "/auth", "/cliente"];

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: Array<{
          name: string;
          value: string;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          options?: any;
        }>,
      ) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;

  // Las rutas de API gestionan su propia autenticación.
  if (path.startsWith("/api")) return response;

  const isPublic = PUBLIC_PREFIXES.some((p) => path.startsWith(p));
  const role = (user?.user_metadata as { role?: string } | undefined)?.role;

  if (!user) {
    if (isPublic) return response;
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // Cliente del portal: solo puede estar en /cliente
  if (role === "client") {
    if (path.startsWith("/cliente")) return response;
    const url = request.nextUrl.clone();
    url.pathname = "/cliente";
    return NextResponse.redirect(url);
  }

  // Administrador autenticado
  if (path === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/panel";
    return NextResponse.redirect(url);
  }

  return response;
}
