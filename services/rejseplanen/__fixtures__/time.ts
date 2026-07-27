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
