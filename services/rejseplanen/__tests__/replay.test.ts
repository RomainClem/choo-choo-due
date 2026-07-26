import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { extractStops, normaliseDeparture } from '../api';
import { FROZEN_NOW, shiftDeparturesToNow } from '../__fixtures__/time';
import type { Departure, DepartureBoardResponse, LocationResponse } from '../types';

/**
 * Replay recorded cassettes (`__fixtures__/recorded/*.json`) through the
 * parsers.
 *
 * This is the test that catches "works with my hand-written fixture, breaks on
 * the real payload". Cassettes are discovered from disk rather than imported so
 * that adding one needs no code change — and so a fresh clone with an empty
 * `recorded/` directory skips instead of failing.
 *
 * Costs no quota: recording is a separate, explicit step
 * (`bun run record:fixtures`).
 */

const RECORDED_DIR = join(import.meta.dir, '..', '__fixtures__', 'recorded');

interface Cassette {
  file: string;
  endpoint: string;
  body: Record<string, unknown>;
}

function loadCassettes(): Cassette[] {
  let files: string[];
  try {
    files = readdirSync(RECORDED_DIR).filter((f) => f.endsWith('.json'));
  } catch {
    return [];
  }

  return files.map((file) => {
    const body = JSON.parse(readFileSync(join(RECORDED_DIR, file), 'utf8')) as Record<
      string,
      unknown
    >;
    const meta = body._meta as { endpoint?: string } | undefined;
    return { file, endpoint: meta?.endpoint ?? '', body };
  });
}

const cassettes = loadCassettes();
const boards = cassettes.filter((c) => c.endpoint === 'departureBoard');
const locations = cassettes.filter((c) => c.endpoint.startsWith('location.'));

describe.skipIf(cassettes.length === 0)('recorded cassettes', () => {
  it('never contains a leaked access ID', () => {
    for (const { file, body } of cassettes) {
      const text = JSON.stringify(body);
      expect(text, file).not.toMatch(/accessId=(?!REDACTED)[^"&]+/);
    }
  });

  it('declares the endpoint it was recorded from', () => {
    for (const { file, endpoint } of cassettes) {
      expect(endpoint, `${file} is missing _meta.endpoint — re-record it`).not.toBe('');
    }
  });
});

describe.skipIf(boards.length === 0)('departureBoard cassettes', () => {
  it('carries the attributes the schema marks required', () => {
    for (const { file, body } of boards) {
      const departures = (body as DepartureBoardResponse).Departure ?? [];
      expect(departures.length, `${file} recorded an empty board — re-record it`).toBeGreaterThan(
        0,
      );

      for (const dep of departures) {
        // Required per attlist.Departure in rejseplanens-api.xml (v2.53).
        for (const attr of ['name', 'type', 'stop', 'stopid', 'time', 'date'] as const) {
          expect(dep[attr], `${file}: Departure.${attr}`).toBeDefined();
        }
      }
    }
  });

  it('normalises every recorded departure without throwing', () => {
    for (const { file, body } of boards) {
      for (const [i, dep] of ((body as DepartureBoardResponse).Departure ?? []).entries()) {
        const n = normaliseDeparture(dep, i);
        expect(n.key, file).toContain(dep.name);
        expect(Number.isFinite(n.when.getTime()), `${file}: departure ${i} parsed to NaN`).toBe(
          true,
        );
        expect(Number.isFinite(n.delayMinutes), `${file}: departure ${i} delay is NaN`).toBe(true);
        expect(typeof n.cancelled, file).toBe('boolean');
      }
    }
  });

  it('lands the first departure on the frozen clock after re-basing', () => {
    for (const { file, body } of boards) {
      const shifted = shiftDeparturesToNow(body as DepartureBoardResponse, FROZEN_NOW);
      const normalised = (shifted.Departure ?? [])
        .map(normaliseDeparture)
        .sort((a, b) => a.scheduled.getTime() - b.scheduled.getTime());

      expect(normalised[0].scheduled.getTime(), file).toBe(FROZEN_NOW.getTime());
      // Everything else stays in the future — the point of re-basing.
      for (const n of normalised) {
        expect(n.scheduled.getTime(), file).toBeGreaterThanOrEqual(FROZEN_NOW.getTime());
      }
    }
  });

  it('preserves realtime delays across re-basing', () => {
    for (const { file, body } of boards) {
      const before = ((body as DepartureBoardResponse).Departure ?? []).map((d, i) =>
        normaliseDeparture(d, i),
      );
      const after = (
        shiftDeparturesToNow(body as DepartureBoardResponse, FROZEN_NOW).Departure ?? []
      ).map((d: Departure, i: number) => normaliseDeparture(d, i));

      expect(
        after.map((n) => n.delayMinutes),
        file,
      ).toEqual(before.map((n) => n.delayMinutes));
    }
  });
});

describe.skipIf(locations.length === 0)('location cassettes', () => {
  it('extracts stops with the three schema-required attributes', () => {
    for (const { file, endpoint, body } of locations) {
      const stops = extractStops(body as LocationResponse);
      expect(stops.length, `${file} extracted no stops — re-record it`).toBeGreaterThan(0);

      for (const stop of stops) {
        // Required per attlist.StopLocation.
        expect(stop.id, `${file}: StopLocation.id`).toBeTruthy();
        expect(stop.extId, `${file}: StopLocation.extId`).toBeTruthy();
        expect(stop.name, `${file}: StopLocation.name`).toBeTruthy();
      }

      // nearbystops is the only service that returns distances.
      if (endpoint === 'location.nearbystops') {
        expect(
          stops.some((s) => typeof s.dist === 'number'),
          file,
        ).toBe(true);
      }
    }
  });
});
