import type { Person, Settings } from "./types";

/**
 * THE THINGS THAT ARE NOT SIGNALS.
 *
 * This file used to hold twenty hand written companies. Barwon Packaging Group,
 * Marlow Plastics, Kerrigan Freight. They were invented so the screens could be
 * judged on shape before a source was wired, and they did that job.
 *
 * They are gone now, and their absence is the point. A feed that carries a
 * single fictional company cannot be trusted about any of the real ones, and the
 * honest complaint about the first build was exactly that: the same twenty
 * names would still be there in five days, because nothing could ever remove
 * them. The feed now starts empty and is filled only by what the scan read this
 * morning.
 *
 * What is left below is not data. It is configuration: who is on the team, when
 * the scan runs, and the fixed list of reasons a person may give for throwing
 * something away.
 */

export const TEAM: Person[] = [
  { initials: "SJ", name: "Sumeet Jogdanker", role: "Senior Solution Analyst" },
  { initials: "AM", name: "Andrew Maxwell", role: "Partner" },
  { initials: "BC", name: "Bianca Cam", role: "GM Strategy" },
  { initials: "MO", name: "Mick O'Neil", role: "GM Transformation" },
  { initials: "AD", name: "Andy Derrick", role: "Advisory" },
  { initials: "ZP", name: "Zac Prinsloo", role: "Mi backend" },
];

export const DEFAULT_SETTINGS: Settings = {
  scanHour: 6,
  scanMinute: 0,
  digestDay: "Friday",
  emailAlerts: true,
  alertRules: [
    { type: "DEAL", immediate: true, recipients: ["AM", "SJ"] },
    { type: "PRESSURE", immediate: true, recipients: ["MO", "SJ"] },
    { type: "PEOPLE", immediate: false, recipients: ["SJ"] },
    { type: "GROWTH", immediate: false, recipients: ["SJ", "BC"] },
  ],
};

export const DISMISS_REASONS = [
  "Not our sector",
  "Too small or too large",
  "Already in delivery with us",
  "Wrong company match",
  "Not a real trigger",
];
