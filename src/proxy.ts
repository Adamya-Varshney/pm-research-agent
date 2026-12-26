import { NextResponse, type NextRequest } from "next/server";

/**
 * Optional password gate. When APP_PASSWORD is set, every page and API route asks for it with the
 * browser's sign-in box (HTTP Basic auth; any username works). Without it, a public deploy would let
 * anyone with the link spend your Ollama and X credits. Leave it unset for local use.
 */
export function proxy(req: NextRequest) {
  const password = process.env.APP_PASSWORD;
  if (!password) return NextResponse.next();

  const header = req.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    try {
      const decoded = atob(header.slice(6));
      const given = decoded.slice(decoded.indexOf(":") + 1);
      if (same(given, password)) return NextResponse.next();
    } catch {
      /* malformed header: fall through to 401 */
    }
  }
  return new NextResponse("Password required.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="PM Research Agent", charset="UTF-8"', "Cache-Control": "no-store" },
  });
}

/** Compare without stopping at the first difference, so timing doesn't reveal the password. */
function same(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export const config = {
  // Everything except Next's static files and the health check (used by uptime monitors).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/health).*)"],
};
