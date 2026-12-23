import { NextResponse, type NextRequest } from "next/server";

const PROTECTED_PREFIXES = ["/match", "/admin"];
const SESSION_COOKIE_NAMES = [
  "better-auth.session_token",
  "__Secure-better-auth.session_token",
];

function hasSessionCookie(request: NextRequest): boolean {
  return SESSION_COOKIE_NAMES.some((name) => Boolean(request.cookies.get(name)?.value));
}

/**
 * Next.js 16 network boundary (`proxy.ts`).
 *
 * SECURITY: Cookie presence here is ONLY a fast UX redirect hint and MUST NEVER
 * be treated as authentication. Every protected Server Component and API route
 * re-validates via `auth.api.getSession({ headers: await headers() })`.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isProtectedPage = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  const isSensitiveApi =
    pathname === "/api/match" ||
    pathname.startsWith("/api/match/") ||
    pathname.startsWith("/api/admin/") ||
    pathname === "/api/me";

  if (isProtectedPage && !hasSessionCookie(request)) {
    const loginUrl = new URL("/", request.url);
    const redirectRes = NextResponse.redirect(loginUrl);
    redirectRes.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
    redirectRes.headers.set("Pragma", "no-cache");
    redirectRes.headers.set("X-Robots-Tag", "noindex, nofollow");
    return redirectRes;
  }

  const response = NextResponse.next();
  if (isProtectedPage || isSensitiveApi) {
    response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
    response.headers.set("Pragma", "no-cache");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return response;
}

export const config = {
  matcher: [
    "/match/:path*",
    "/admin/:path*",
    "/api/match/:path*",
    "/api/admin/:path*",
    "/api/me",
  ],
};
