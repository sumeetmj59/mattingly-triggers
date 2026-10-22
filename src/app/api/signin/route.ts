import { NextResponse } from "next/server";
import { SESSION_COOKIE, sessionToken, teamPassword } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Sign in.
 *
 * The password is compared here and nowhere else. It is never sent to the
 * browser, never put in a NEXT_PUBLIC variable, and never checked in client
 * code, which is what separates this from the name picker it replaced.
 *
 * A wrong password gets a deliberate pause. Not security theatre: without it a
 * script can try a short word list in under a second, and this is one shared
 * password for a whole team.
 */
export async function POST(req: Request) {
  let body: { password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  if ((body.password ?? "") !== teamPassword()) {
    await new Promise((r) => setTimeout(r, 600));
    return NextResponse.json({ error: "That password is wrong" }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, sessionToken(), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    /* Secure only off localhost, or the cookie is dropped in development. */
    secure: process.env.NODE_ENV === "production",
    /* A working day. Long enough that nobody signs in twice before lunch,
       short enough that a laptop left on a client site is not a key. */
    maxAge: 60 * 60 * 12,
  });
  return res;
}
