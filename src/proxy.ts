import { NextResponse, type NextRequest } from "next/server";

// Production aliases must use one OAuth audience and cookie origin. Redirect
// visitors before rendering the login form on another Vercel production alias.
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path === "/app/vendors" || path.startsWith("/app/vendors/")) {
    return NextResponse.json(
      { error: "Route not found." },
      { status: 404 },
    );
  }
  if (
    /^\/(?:mcp|oauth|connect)(?:\/|$)|^\/\.well-known\/oauth-|^\/api\/(?:tokens|oauth)(?:\/|$)/.test(
      path,
    )
  ) {
    return NextResponse.json(
      { error: "Integration endpoint not found." },
      { status: 404 },
    );
  }
  if (
    (path === "/app" || path.startsWith("/app/")) &&
    !request.cookies.has("of_session")
  ) {
    const destination = request.nextUrl.clone();
    destination.pathname = "/login";
    destination.searchParams.set("next", path + request.nextUrl.search);
    return NextResponse.redirect(destination, 307);
  }
  if (process.env.VERCEL_ENV === "production" && process.env.APP_URL) {
    const canonical = new URL(process.env.APP_URL);
    if (request.nextUrl.origin !== canonical.origin) {
      const destination = request.nextUrl.clone();
      destination.protocol = canonical.protocol;
      destination.host = canonical.host;
      return NextResponse.redirect(destination, 307);
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: "/((?!_next/static|_next/image|favicon.ico).*)",
};
