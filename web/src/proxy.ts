import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = new Set(["/", "/login", "/request", "/set-password", "/style"]);

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_next/") ||
    pathname === "/logo.svg" ||
    pathname === "/icon.svg"
  ) {
    return NextResponse.next();
  }

  const signedIn = Boolean(getSessionCookie(request));
  if (!signedIn && !PUBLIC.has(pathname) && !pathname.startsWith("/set-password")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
