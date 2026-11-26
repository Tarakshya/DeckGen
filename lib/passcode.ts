// The passcode that guards live runs (each costs real API money). Compared on the server, never sent
// to the browser. Forgiving about capital letters and stray spaces, so a phone keyboard can't lock
// T out. Server-only.

import { createHash, timingSafeEqual } from 'node:crypto';

export const normalizePasscode = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

export function passcodeOk(given: unknown): boolean {
  const want = process.env.PITCH_PASSCODE;
  if (!want || typeof given !== 'string' || !given.trim()) return false;
  const h = (s: string) => createHash('sha256').update(normalizePasscode(s)).digest();
  return timingSafeEqual(h(given), h(want));
}

// Best-effort daily cap on new runs. Without a database this is per server instance, so it is a
// speed bump, not a guarantee; the hard ceiling is the monthly spend limit on the app's API key.
const runsToday = new Map<string, number>();
export const DAILY_RUNS = Number(process.env.THESIS_RUNS_PER_DAY ?? 10);
export function takeRun(): boolean {
  const day = new Date().toISOString().slice(0, 10);
  for (const k of runsToday.keys()) if (k !== day) runsToday.delete(k);
  const used = runsToday.get(day) ?? 0;
  if (used >= DAILY_RUNS) return false;
  runsToday.set(day, used + 1);
  return true;
}
