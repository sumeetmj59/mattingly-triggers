"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoMark } from "./Logo";
import { useStore } from "@/lib/store";

/**
 * THE NAVIGATION.
 *
 * Eight items became four. Could reach, Ignored, Weekly and Looking for are
 * gone, and that is a decision about the product rather than about the bar.
 * Eight tabs told a person there were eight places a company might be, which is
 * seven more than anybody keeps in their head on a Thursday morning. The table
 * is the product. Everything else is either a shortlist of what you acted on,
 * a log of what ran, or the honest statement of where the data comes from.
 *
 * The lockup follows mattingly.com.au, where the nav sits inside an olive pill
 * in the corner rather than stretched across a white rule. The mark is 30px
 * here rather than the 18px it was, because a logo small enough to be missed is
 * a logo doing nothing.
 */

const ITEMS = [
  { href: "/scanner", label: "Scanner" },
  { href: "/favourites", label: "Favourites" },
  { href: "/history", label: "Scan history" },
  { href: "/sources", label: "Sources" },
] as const;

export function Nav() {
  const path = usePathname();
  const { counts, signOut } = useStore();

  return (
    <header
      className="sticky top-0 z-40"
      /* Dark, so it sits on top of the console without a seam. A pale bar
         above a near black page reads as two pages stapled together. */
      style={{
        background: "#0a0e0d",
        borderBottom: "1px solid rgba(255,255,255,0.09)",
      }}
    >
      <div className="mx-auto flex w-full max-w-[1480px] items-center gap-6 px-8 py-4">
        {/* ------------------------------------------------------- lockup */}
        <Link href="/scanner" className="flex items-center gap-3">
          <LogoMark size={30} tone="light" />
          <span
            className="font-bold"
            style={{
              fontSize: 15,
              letterSpacing: "0.14em",
              color: "#fff",
            }}
          >
            TRIGGERS
          </span>
        </Link>

        {/* --------------------------------------------------- the olive pill */}
        <nav
          className="ml-auto flex items-center gap-1 rounded-[999px] p-1.5"
          style={{ background: "var(--color-olive)" }}
        >
          {ITEMS.map((it) => {
            const active = path === it.href || path.startsWith(`${it.href}/`);
            const badge =
              it.href === "/favourites"
                ? counts.favourite
                : it.href === "/scanner"
                  ? counts.unseen
                  : 0;

            return (
              <Link
                key={it.href}
                href={it.href}
                className="flex items-center gap-2 rounded-[999px] px-4 py-2 font-semibold transition-all"
                style={{
                  fontSize: 13,
                  background: active ? "#fff" : "transparent",
                  color: active ? "var(--color-dark)" : "rgba(255,255,255,0.85)",
                }}
              >
                {it.label}
                {badge > 0 && (
                  <span
                    className="num rounded-[999px] px-1.5 py-0.5 font-bold"
                    style={{
                      fontSize: 10,
                      background: active
                        ? "var(--color-olive)"
                        : "rgba(255,255,255,0.22)",
                      color: "#fff",
                    }}
                  >
                    {badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* No avatar and no initials. Sign in collects no name, so putting a
            circle with two letters in it would be inventing one. */}
        <button
          onClick={signOut}
          className="pill"
          style={{
            borderColor: "rgba(255,255,255,0.28)",
            color: "rgba(255,255,255,0.75)",
          }}
        >
          Sign out
        </button>
      </div>
    </header>
  );
}
