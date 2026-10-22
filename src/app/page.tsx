"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LogoHorizontal } from "@/components/Logo";
import { useStore } from "@/lib/store";

/**
 * THE ENTRANCE.
 *
 * Three rules, and every one of them came from being told the last version was
 * wrong.
 *
 * One screen, no scroll. The whole thing is locked to the viewport height and
 * nothing below the fold exists, because a login page you have to scroll is a
 * login page that is doing too much.
 *
 * Almost no words. One name, one line, one field. The paragraph about six
 * registers and five industries is gone. A person signing into their own tool
 * does not need to be told what it is.
 *
 * It moves. A gold hairline falls through the register traffic behind the
 * glass, and the traffic itself drifts upward. Nothing is decorative for its
 * own sake: what it says is that the thing is already reading and you are
 * late.
 *
 * One field. The password is the whole gate. Initials are gone, so nothing
 * here collects a name.
 */

/** Register traffic, drifting behind the glass. Shapes, not claims. */
const TRAFFIC = [
  "ACCC    Asset acquisition lodged",
  "ASX     Director appointment",
  "NEWS    Freight brokerage acquired",
  "ACCC    Quarry products, Harlaxton",
  "TRADE   New distribution centre",
  "ASX     Trading halt",
  "ACCC    Dairy processor, target named",
  "PLAN    Factory extension lodged",
  "NEWS    Administrators appointed",
  "ASX     Asset disposal",
  "TRADE   Second site, hiring surge",
  "ACCC    Fire protection, roll up",
];

export default function SignInPage() {
  const router = useRouter();
  const { signIn } = useStore();

  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/signin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "That did not work");
        setBusy(false);
        return;
      }
      signIn();
      router.push("/scanner");
    } catch {
      setError("Could not reach the server");
      setBusy(false);
    }
  }

  return (
    <main className="console relative h-screen w-screen overflow-hidden">
      {/* ------------------------------------------------ register traffic */}
      <div className="traffic" aria-hidden>
        <div className="traffic-run">
          {[...TRAFFIC, ...TRAFFIC].map((line, i) => (
            <div key={i} className="traffic-line">
              {line}
            </div>
          ))}
        </div>
      </div>

      {/* the hairline falling through it */}
      <div className="scanline" aria-hidden />

      {/* -------------------------------------------------------- the glass */}
      <div className="relative z-10 flex h-full items-center justify-center px-6">
        <form onSubmit={submit} className="a-pop glass w-full max-w-[520px] p-12">
          {/* The official Mattingly lockup, mark and wordmark, straight off
              the SharePoint brand set. Nothing redrawn. */}
          <LogoHorizontal height={38} tone="light" />

          <h1
            className="mt-9 font-bold"
            style={{
              fontSize: 58,
              lineHeight: 1,
              letterSpacing: "0.02em",
              color: "#fff",
            }}
          >
            TRIGGERS
          </h1>

          <div
            className="mt-3"
            style={{
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: "0.3em",
              color: "var(--color-gold)",
            }}
          >
            READING SIX REGISTERS
          </div>

          <div className="mt-11 flex items-center gap-3">
            <input
              ref={ref}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              autoComplete="current-password"
              className="field flex-1"
            />
            {/*
              The busy state keeps the word and the width.

              It was an ellipsis on its own, which collapsed the button to a
              gold blob the moment it was pressed. That is the worst possible
              moment to stop communicating, because the first jump to the
              scanner compiles on demand in development and can hold here for
              fifteen seconds. A person watching a blob for fifteen seconds
              concludes the tool is broken, and they are right to.
            */}
            <button type="submit" disabled={busy} className="enter">
              {busy && <span className="ring" aria-hidden />}
              {busy ? "OPENING" : "ENTER"}
            </button>
          </div>

          <div style={{ minHeight: 22 }}>
            {error && (
              <p
                className="a-fade mt-3 font-semibold"
                style={{ fontSize: 12, color: "#e0795a" }}
              >
                {error}
              </p>
            )}
          </div>
        </form>
      </div>

      {/* ------------------------------------------------------------ foot */}
      <div
        className="absolute inset-x-0 bottom-0 z-10 flex justify-center pb-7"
        aria-hidden
      >
        <span
          style={{
            fontSize: 9,
            letterSpacing: "0.34em",
            color: "rgba(255,255,255,0.3)",
          }}
        >
          ACCC · ASIC · ASX · PLANNING · TRADE · NEWS
        </span>
      </div>
    </main>
  );
}
