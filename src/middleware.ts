import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, tokenIsValid } from "@/lib/auth";

/**
 * THE GATE.
 *
 * Every route except the sign in screen and the sign in endpoint requires a
 * valid session cookie. This runs before any page renders, which is the point:
 * the old guard was a useEffect inside a client component, so the protected
 * page was already in the browser by the time it decided you were not allowed
 * to see it.
 *
 * It lives in src rather than at the project root. Next.js looks in exactly one
 * of those two places depending on whether the app uses a src directory, and it
 * does not warn when the file is in the other. Written at the root first, this
 * silently did nothing: /scanner answered 200 with no cookie at all. Worth
 * knowing, because a security control that fails quietly is worse than none.
 *
 * The scan endpoints are behind it too. They are the expensive ones, and an
 * open scan endpoint on a laptop on a client's wifi is an invitation.
 *
 * The cron route is the one exception, because Vercel's scheduler calls it with
 * a bearer token and no cookie. That route checks CRON_SECRET itself.
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const signedIn = tokenIsValid(req.cookies.get(SESSION_COOKIE)?.value);

  if (pathname.startsWith("/api/cron")) return NextResponse.next();

  const isSignInRoute = pathname === "/" || pathname === "/api/signin";

  /* Signed in and standing at the door. Send them inside. */
  if (signedIn && pathname === "/") {
    return NextResponse.redirect(new URL("/scanner", req.url));
  }

  if (!signedIn && !isSignInRoute) {
    /* An API call answers honestly rather than redirecting, so a fetch does
       not silently receive the HTML of the sign in page and try to parse it
       as JSON, which is the single most confusing failure in this shape. */
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/", req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|brand|favicon.ico).*)"],
};
