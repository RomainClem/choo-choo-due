/**
 * Time helpers for building deterministic Rejseplanen fixtures.
 *
 * Departure boards are inherently relative ("in 3 minutes"), so fixtures must
 * be generated against a *frozen* clock rather than hardcoding timestamps —
 * absolute dates silently rot into the past and turn "3′" into "now".
 *
 * Every test run pins `TZ=Europe/Copenhagen` (see the `test` / `test:e2e`
 * scripts) so the local-time components below mean the same instant on any
 * machine, and HAFAS's timezone-less "local wall clock" strings are unambiguous.
 *
 * This module deliberately has **no runtime imports** — `e2e/` loads it from a
 * plain Node process where pulling in `client.ts` (and therefore
 * `expo-constants`) would blow up. Type-only imports are erased, so they're fine.
 */

import type { Departure } from '../types';

/**
 * The instant all fixtures and tests treat as "now".
 * Constructed from local components, so it is TZ-agnostic by itself; combined
 * with the pinned TZ it resolves to 2026-07-26T14:30:00+02:00.
 */
export const FROZEN_NOW = new Date(2026, 6, 26, 14, 30, 0, 0);

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Format a Date as a HAFAS local date string, "YYYY-MM-DD". */
export function hafasDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Format a Date as a HAFAS local time string, "HH:MM:SS". */
export function hafasTime(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** A new Date `minutes` after `base` (accepts negatives). */
export function plusMinutes(base: Date, minutes: number): Date {
  return new Date(base.getTime() + minutes * 60_000);
}

/**
 * Parse a HAFAS date + time pair into a local Date.
 *
 * Mirrors `parseDateTime` in `../api.ts`. It is duplicated rather than imported
 * to keep this module dependency-free (see the file header); a test in
 * `__tests__/fixtures.test.ts` asserts the two stay in agreement.
 */
export function parseHafas(date: string, time: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm, ss] = time.split(':').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0, ss ?? 0);
}

/**
 * Re-base a recorded departure board so its first departure lands on `now`,
 * preserving the spacing between departures and every realtime delay.
 *
 * This is what makes a cassette recorded weeks ago still exercise "the next
 * train is in 2 minutes" logic. Returns a new object; the input is untouched.
 * Boards with no parseable departure are returned unchanged.
 */
export function shiftDeparturesToNow<T extends { Departure?: Departure[] }>(
  board: T,
  now: Date = FROZEN_NOW,
): T {
  const departures = board.Departure ?? [];

  const scheduled = departures
    .map((d) => parseHafas(d.date, d.time).getTime())
    .filter((t) => Number.isFinite(t));
  if (scheduled.length === 0) return board;

  const deltaMs = now.getTime() - Math.min(...scheduled);

  return {
    ...board,
    Departure: departures.map((dep) => {
      const shifted: Departure = { ...dep };
      const at = new Date(parseHafas(dep.date, dep.time).getTime() + deltaMs);
      shifted.date = hafasDate(at);
      shifted.time = hafasTime(at);
      if (dep.rtDate && dep.rtTime) {
        const rtAt = new Date(parseHafas(dep.rtDate, dep.rtTime).getTime() + deltaMs);
        shifted.rtDate = hafasDate(rtAt);
        shifted.rtTime = hafasTime(rtAt);
      }
      return shifted;
    }),
  };
}
