"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { DEFAULT_SETTINGS, TEAM } from "./seed";
import { FILTER_VERSION, MAX_AGE_DAYS, NOW_ISO, dayKey } from "./format";
import type { Person, ScanRun, Settings, Signal, Standing } from "./types";

/**
 * THE STORE.
 *
 * One context, persisted to localStorage, holding everything the screens read.
 * Supabase comes later. When it does, every function below becomes a fetch and
 * no component changes shape, which is the whole reason the components never
 * touch storage themselves.
 *
 * Keys are versioned. Bump the version and every browser resets cleanly rather
 * than half loading an old shape and throwing on a missing field. Version four
 * is the standing rework: the five state workflow nobody had agreed to became
 * four decisions a person actually makes.
 */
const KEY = "mattingly.triggers.v4";

/**
 * How many runs are kept. A run carries its signals and a sample of what it
 * threw away, so the history is not a few bytes per morning. Thirty is a month
 * of scanning, longer than anybody looks back, and it keeps the whole store
 * comfortably inside a localStorage quota.
 */
const RUNS_KEPT = 30;

/**
 * How long an ignored finding stays ignored.
 *
 * Seven days, because the reason something gets ignored is almost always that
 * nothing had happened at that company yet, and in a week something might have.
 * Ignoring is a snooze, not a delete, and nothing in this product deletes a
 * company on the strength of one quiet morning.
 */
export const IGNORE_DAYS = 7;

interface Persisted {
  signals: Signal[];
  runs: ScanRun[];
  settings: Settings;
  who: string | null;
}

export interface StandingCounts {
  unseen: number;
  favourite: number;
  could: number;
  ignored: number;
}

interface StoreValue {
  ready: boolean;

  /**
   * Who is signed in.
   *
   * Null for the whole of build one. Sign in is a single shared password and
   * collects no name, so nothing in the product knows who is at the keyboard.
   * The type stays, and every screen still reads it, so the day Microsoft 365
   * lands this becomes a real person and the history pages start carrying
   * names again without a single component changing shape.
   */
  who: Person | null;
  signIn: () => void;
  signOut: () => void;

  /** Every finding held, with expired ignores already returned to unseen. */
  signals: Signal[];
  runs: ScanRun[];
  settings: Settings;
  now: string;

  lastRun: ScanRun | null;
  scannedToday: boolean;

  /** How many sit in each tab. The nav reads these and nothing else. */
  counts: StandingCounts;

  /**
   * The only decision function. Favourite, could reach, ignore, or back to
   * unseen, stamped with who did it and when, because the first question anyone
   * asks about a filed company is who filed it.
   */
  setStanding: (id: string, standing: Standing, note?: string) => void;

  recordRun: (run: ScanRun) => void;
  /**
   * Adds what a live scan found. Anything already held keeps the standing a
   * person put it in, so a company favourited yesterday is not reset because
   * the register still lists it this morning.
   */
  mergeSignals: (incoming: Signal[]) => void;
  updateSettings: (next: Partial<Settings>) => void;
  resetAll: () => void;
}

const Ctx = createContext<StoreValue | null>(null);

/** The part of a finding a person owns rather than the scanner. */
function decisionOf(s: Signal): Partial<Signal> {
  return {
    standing: s.standing,
    standingBy: s.standingBy,
    standingAt: s.standingAt,
    standingNote: s.standingNote,
  };
}

/** Days between two dates, floored, never negative. */
function daysSince(iso: string, now: string): number {
  const ms = new Date(now).getTime() - new Date(iso).getTime();
  return Math.max(0, Math.floor(ms / 86_400_000));
}

/**
 * Returns an ignored finding to unseen once its week is up.
 *
 * This runs on read rather than on a timer, because a timer that fires while
 * the tab is closed does not exist, and the only moment the expiry has to be
 * correct is the moment somebody looks.
 */
/**
 * THROWS OUT WHAT HAS GONE OFF.
 *
 * The age ceiling in the scan only governs what a scan reads. It has no view of
 * what the browser is already holding, and the browser holds thirty runs. A
 * store built before the ceiling existed therefore kept every stale finding it
 * had ever been given, which is exactly what happened: sixteen items older than
 * sixty days were still on screen, the oldest published in 2021, and the report
 * read forty one companies when the morning's scan had found twenty two.
 *
 * Favourites are not spared. A company somebody starred in August on the
 * strength of a five year old article is not a lead, it is the same mistake
 * with a star on it.
 */
function dropStale(list: Signal[], now: string): Signal[] {
  const cutoff = new Date(now).getTime() - MAX_AGE_DAYS * 86_400_000;
  const next = list.filter((s) => {
    /* Judged under rules that no longer exist. This is the Glassons fix: a
       clothing retailer kept under the old filters stayed on screen for a week
       after the retail veto that would have stopped it was written. */
    if ((s.filterVersion ?? 0) < FILTER_VERSION) return false;
    const t = Date.parse(s.publishedAt);
    return Number.isFinite(t) && t >= cutoff;
  });
  return next.length === list.length ? list : next;
}

function expireIgnores(list: Signal[], now: string): Signal[] {
  let changed = false;
  const next = list.map((s) => {
    if (s.standing !== "ignored" || !s.standingAt) return s;
    if (daysSince(s.standingAt, now) < IGNORE_DAYS) return s;
    changed = true;
    return {
      ...s,
      standing: "unseen" as Standing,
      standingBy: undefined,
      standingAt: undefined,
      standingNote: undefined,
    };
  });
  return changed ? next : list;
}

function load(): Persisted | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Persisted;
    if (!Array.isArray(parsed.signals) || !parsed.settings) return null;
    return parsed;
  } catch {
    return null;
  }
}

function save(p: Persisted) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* private browsing, quota, or a locked down profile. Not fatal. */
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  /* Empty until a scan runs. There is no starting content and there should not
     be, because anything sitting here on first load was written by us. */
  const [signals, setSignals] = useState<Signal[]>([]);
  const [runs, setRuns] = useState<ScanRun[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [who, setWho] = useState<string | null>(null);

  /* Hydrate once, on the client only, so the server render stays stable. */
  useEffect(() => {
    const p = load();
    if (p) {
      const now = new Date().toISOString();
      setSignals(dropStale(expireIgnores(p.signals, now), now));
      setRuns(p.runs ?? []);
      setSettings({ ...DEFAULT_SETTINGS, ...p.settings });
      setWho(p.who ?? null);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    save({ signals, runs, settings, who });
  }, [ready, signals, runs, settings, who]);

  const patch = useCallback((id: string, next: Partial<Signal>) => {
    setSignals((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...next } : s)),
    );
  }, []);

  const value = useMemo<StoreValue>(() => {
    const lastRun = runs.length ? runs[runs.length - 1] : null;
    const scannedToday = lastRun
      ? dayKey(lastRun.finishedAt) === dayKey(NOW_ISO)
      : false;

    const counts: StandingCounts = {
      unseen: 0,
      favourite: 0,
      could: 0,
      ignored: 0,
    };
    for (const s of signals) counts[s.standing] += 1;

    return {
      ready,
      who: who ? (TEAM.find((p) => p.initials === who) ?? null) : null,
      /* Signed in is a cookie, not a person. Nothing is stored here. */
      signIn: () => setWho(null),
      signOut: () => {
        /* The session is the cookie, so it has to be cleared on the server.
           Forgetting the initials locally without that leaves a signed in
           browser sitting on a sign in screen that redirects straight back. */
        void fetch("/api/signout", { method: "POST" }).finally(() => {
          setWho(null);
          if (typeof window !== "undefined") window.location.href = "/";
        });
      },

      signals,
      runs,
      settings,
      now: NOW_ISO,
      lastRun,
      scannedToday,
      counts,

      setStanding: (id, standing, note) => {
        if (standing === "unseen") {
          patch(id, {
            standing,
            standingBy: undefined,
            standingAt: undefined,
            standingNote: undefined,
          });
          return;
        }
        patch(id, {
          standing,
          standingBy: who ?? undefined,
          standingAt: new Date().toISOString(),
          standingNote: note,
        });
      },

      /* Who pressed the button is stamped here rather than in the API route,
         because the route has no session and the browser does. */
      recordRun: (run) =>
        setRuns((prev) =>
          [...prev, { ...run, ranBy: run.ranBy ?? who ?? "Unknown" }].slice(
            -RUNS_KEPT,
          ),
        ),

      mergeSignals: (incoming) =>
        setSignals((prev) => {
          const held = new Map(prev.map((s) => [s.id, s]));
          for (const s of incoming) {
            const existing = held.get(s.id);
            /* Refresh the facts, keep the human decision. */
            held.set(s.id, existing ? { ...s, ...decisionOf(existing) } : s);
          }
          const now = new Date().toISOString();
          return dropStale(expireIgnores([...held.values()], now), now);
        }),

      updateSettings: (next) => setSettings((prev) => ({ ...prev, ...next })),
      resetAll: () => {
        setSignals([]);
        setRuns([]);
        setSettings(DEFAULT_SETTINGS);
      },
    };
  }, [ready, signals, runs, settings, who, patch]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): StoreValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStore must be called inside StoreProvider");
  return v;
}
