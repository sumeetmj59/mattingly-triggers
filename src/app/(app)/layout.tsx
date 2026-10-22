"use client";

import { usePathname } from "next/navigation";
import { Nav } from "@/components/Nav";
import { useStore } from "@/lib/store";

/**
 * The signed in shell.
 *
 * The guard that used to live here is gone, and its absence is the fix rather
 * than an omission. It was a useEffect that redirected to the sign in screen
 * when no name was held in localStorage. Two things were wrong with that. The
 * protected page had already been sent to the browser by the time it ran, so it
 * hid a screen rather than protecting one. And now that the real gate is a
 * cookie checked in middleware, a browser holding a valid cookie but no local
 * name would have been bounced to the sign in screen, which the middleware
 * would immediately bounce back here, forever.
 *
 * Authorisation is the cookie. This file is layout.
 */
export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const path = usePathname();
  const { ready } = useStore();

  /* The scanner is full bleed, because the table and its panel run the width
     of the page the way the sections on mattingly.com.au do. Every other
     screen still sits in a measured column. */
  const fullBleed = path === "/scanner";

  if (!ready) {
    return (
      <div
        className="flex min-h-screen items-center justify-center"
        style={{ background: "var(--color-stone)" }}
      >
        <span
          className="a-spin inline-block rounded-full"
          style={{
            width: 18,
            height: 18,
            border: "2px solid rgba(16,24,32,0.14)",
            borderTopColor: "var(--color-olive)",
          }}
          aria-hidden
        />
      </div>
    );
  }

  /*
   * The shell takes the colour of the screen inside it.
   *
   * It was pale for every route, which is fine behind the light screens and
   * wrong behind the console: any pixel the dark page did not cover, at the
   * edges or below the fold, came back as a pale stripe against near black.
   * overflow-x is clipped here for the same reason, so a wide table can never
   * push the page sideways and expose the body underneath it.
   */
  return (
    <div
      className="min-h-screen overflow-x-hidden"
      style={{ background: fullBleed ? "#0d1211" : "var(--color-stone)" }}
    >
      <Nav />
      {fullBleed ? (
        children
      ) : (
        <div className="mx-auto w-full max-w-[1400px] px-8 py-10">
          {children}
        </div>
      )}
    </div>
  );
}
