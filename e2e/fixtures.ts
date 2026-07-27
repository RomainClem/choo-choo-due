/**
 * E2E view of the shared fixtures.
 *
 * The mock data itself lives in `services/rejseplanen/__fixtures__` so the unit
 * and E2E suites cannot drift apart. This module only adapts it to what the
 * browser tests need: concrete response objects (Playwright serialises them to
 * JSON) built against the same frozen clock the page's `Date.now()` is pinned to
 * in `helpers.ts`.
 *
 * Imports are relative rather than `@/…` — Playwright's TypeScript loader
 * resolves tsconfig `paths` less reliably than Metro does, and this file has to
 * work in a plain Node process. That's also why the fixtures directory keeps no
 * runtime dependency on `client.ts` / `expo-constants`.
 */

import {
  defaultDepartureBoard,
  FROZEN_NOW,
  messyDepartureBoard,
} from '../services/rejseplanen/__fixtures__';

export {
  absentDepartureBoard,
  authError,
  emptyDepartureBoard,
  emptySearchResponse,
  FROZEN_NOW,
  locationError,
  nearbyResponse,
  paramError,
  quotaError,
  SAVED_SORGENFRI,
  searchResponse,
  SORGENFRI,
} from '../services/rejseplanen/__fixtures__';

/** `departureBoard` — two upcoming departures, relative to the frozen clock. */
export const departureResponse = defaultDepartureBoard(FROZEN_NOW);

/** `departureBoard` — cancellations, early/late services, a midnight crossing. */
export const messyDepartureResponse = messyDepartureBoard(FROZEN_NOW);
