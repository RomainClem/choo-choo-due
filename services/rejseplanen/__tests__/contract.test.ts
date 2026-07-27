import { describe, expect, it } from 'bun:test';

import { isContractRun } from '../../../test/setup';
import { departureBoard, nearbyStops, searchStops } from '../api';

/**
 * Contract test — the **only** test allowed to call the live API.
 *
 *   bun run test:contract        # needs REJSEPLANEN_ACCESS_ID in .env
 *
 * Mocks buy speed and a free CI, but they cost you the ability to notice the API
 * changing underneath you. This buys that back for ~3 requests: run it by hand
 * after a Rejseplanen announcement, or on the monthly schedule in
 * `.github/workflows/contract.yml`. It is skipped by default and never runs in
 * the normal `bun test` / CI path, so it cannot drain the quota by accident.
 *
 * Assertions stay deliberately shallow — presence, type and shape of the fields
 * `services/` actually depends on. This is a canary, not a second test suite:
 * it must fail when the contract breaks and never because Copenhagen's timetable
 * changed.
 *
 * When it fails: curl the endpoint it flagged (see the README's sanity-check
 * section), then update `types.ts` and the fixtures to match what the API now
 * returns.
 */

// Sorgenfri St. — small, stable, always has departures during service hours.
const STOP_EXT_ID = '8600858';
const COPENHAGEN = { lat: 55.6761, lon: 12.5683 };

describe.skipIf(!isContractRun)('live API contract', () => {
  it('has credentials configured', () => {
    expect(
      process.env.REJSEPLANEN_ACCESS_ID,
      'RUN_CONTRACT=1 but REJSEPLANEN_ACCESS_ID is unset — see .env.example',
    ).toBeTruthy();
  });

  it('location.name still returns stops with id, extId and name', async () => {
    const stops = await searchStops('Sorgenfri');

    expect(stops.length).toBeGreaterThan(0);
    for (const stop of stops) {
      expect(typeof stop.id).toBe('string');
      expect(typeof stop.extId).toBe('string');
      expect(typeof stop.name).toBe('string');
    }
    // The response envelope is still one of the two shapes extractStops knows.
    expect(stops.some((s) => s.name.toLowerCase().includes('sorgenfri'))).toBe(true);
  });

  it('location.nearbystops still returns distances', async () => {
    const stops = await nearbyStops(COPENHAGEN.lat, COPENHAGEN.lon);

    expect(stops.length).toBeGreaterThan(0);
    expect(stops.some((s) => typeof s.dist === 'number')).toBe(true);
  });

  it('departureBoard still returns the fields normaliseDeparture reads', async () => {
    const departures = await departureBoard(STOP_EXT_ID);

    // Outside service hours this can legitimately be empty; don't fail on it.
    if (departures.length === 0) {
      console.warn('departureBoard returned no departures — outside service hours?');
      return;
    }

    for (const dep of departures) {
      expect(typeof dep.name).toBe('string');
      // HAFAS local formats: "YYYY-MM-DD" and "HH:MM:SS".
      expect(dep.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(dep.time).toMatch(/^\d{2}:\d{2}:\d{2}$/);
      if (dep.rtDate !== undefined) expect(dep.rtDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (dep.rtTime !== undefined) expect(dep.rtTime).toMatch(/^\d{2}:\d{2}:\d{2}$/);
      if (dep.cancelled !== undefined) expect(typeof dep.cancelled).toBe('boolean');
    }

    // Schema-required attributes we model but don't consume — if these vanish,
    // the fixtures are lying about the payload shape.
    const first = departures[0];
    expect(first.type).toBeDefined();
    expect(first.stop).toBeDefined();
    expect(first.stopid).toBeDefined();
  });
});
