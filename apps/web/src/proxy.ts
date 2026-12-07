import { NextResponse, type NextRequest } from "next/server";

/**
 * Runs before routes (Next.js 16 "proxy", formerly middleware). Two cheap
 * checks; the real ones are in every route and page (src/lib/auth.ts):
 * - pages that need a user redirect to /login when there is no session cookie;
 * - API requests that change data must come from this site (Origin check
 *   against cross-site request forgery, on top of SameSite=Lax cookies).
 */
const SESSION_COOKIE = "makam_session";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/api/")) {
    if (!SAFE_METHODS.has(request.method)) {
      const origin = request.headers.get("origin");
      if (origin && origin !== request.nextUrl.origin && new URL(origin).host !== request.headers.get("host")) {
        return NextResponse.json({ error: "Запрос с другого сайта отклонён" }, { status: 403 });
      }
    }
    return NextResponse.next();
  }
  if (!request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*", "/projects/:path*", "/production/:path*", "/team", "/account"],
};
