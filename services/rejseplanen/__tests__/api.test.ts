import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  mock,
  setSystemTime,
  spyOn,
} from 'bun:test';

import {
  FROZEN_NOW,
  defaultDepartureBoard,
  emptyDepartureBoard,
  flatLocationResponse,
  locationResponse,
  makeDeparture,
  makeStop,
  nearbyResponse,
  searchResponse,
} from '../__fixtures__';
import {
  departureBoardNormalised,
  extractStops,
  nearbyStops,
  normaliseDeparture,
  parseDateTime,
  searchStops,
} from '../api';
import type { StopLocation } from '../types';

/**
 * Mock data comes from `../__fixtures__` — shared with the E2E suite so both
 * hold the same belief about what the API returns. Network access is blocked by
 * `test/setup.ts`, so anything hitting `fetch` must stub it explicitly.
 */

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function stubFetch(body: unknown) {
  return spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse(body));
}

// Departure fixtures are relative to FROZEN_NOW; pin the clock so the
// assertions below mean the same thing on every run and every machine.
beforeAll(() => setSystemTime(FROZEN_NOW));
afterAll(() => setSystemTime());

describe('parseDateTime', () => {
  it('parses a HAFAS local date + time into a local Date', () => {
    const d = parseDateTime('2026-07-22', '14:05:30');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(6); // July — JS months are 0-indexed
    expect(d.getDate()).toBe(22);
    expect(d.getHours()).toBe(14);
    expect(d.getMinutes()).toBe(5);
    expect(d.getSeconds()).toBe(30);
  });

  it('returns an Invalid Date for non-numeric input', () => {
    // Note: Number('') is 0, so empty strings do NOT produce an Invalid Date —
    // only genuinely non-numeric segments do. normaliseDeparture guards the
    // resulting NaN delay with Number.isFinite.
    expect(Number.isNaN(parseDateTime('not-a-date', '14:05:00').getTime())).toBe(true);
  });
});

describe('normaliseDeparture', () => {
  it('uses the scheduled time and zero delay when no realtime fields are present', () => {
    const n = normaliseDeparture(makeDeparture(), 0);
    expect(n.when.getTime()).toBe(n.scheduled.getTime());
    expect(n.delayMinutes).toBe(0);
    expect(n.cancelled).toBe(false);
  });

  it('computes a positive delay from rtDate/rtTime', () => {
    const n = normaliseDeparture(makeDeparture({ inMinutes: 0, delayMinutes: 5 }), 0);
    expect(n.delayMinutes).toBe(5);
    expect(n.when.getHours()).toBe(14);
    expect(n.when.getMinutes()).toBe(35);
  });

  it('computes a negative delay for an early departure', () => {
    expect(normaliseDeparture(makeDeparture({ delayMinutes: -3 }), 0).delayMinutes).toBe(-3);
  });

  it('computes the delay across midnight using the realtime date', () => {
    // Scheduled 23:55 today, running 15 min late into tomorrow.
    const n = normaliseDeparture(makeDeparture({ inMinutes: 9 * 60 + 25, delayMinutes: 15 }), 0);
    expect(n.scheduled.getHours()).toBe(23);
    expect(n.scheduled.getMinutes()).toBe(55);
    expect(n.when.getDate()).toBe(27);
    expect(n.delayMinutes).toBe(15);
  });

  it('falls back to zero delay when the date is malformed', () => {
    const n = normaliseDeparture(makeDeparture({ delayMinutes: 5, date: 'garbage' }), 0);
    expect(n.delayMinutes).toBe(0);
  });

  it('prefers the realtime track over the scheduled one', () => {
    expect(normaliseDeparture(makeDeparture({ track: '3', rtTrack: '5' }), 0).track).toBe('5');
    expect(normaliseDeparture(makeDeparture({ track: '3' }), 0).track).toBe('3');
  });

  it('coerces cancelled to a boolean and defaults direction to an empty string', () => {
    const n = normaliseDeparture(makeDeparture({ cancelled: true, direction: undefined }), 0);
    expect(n.cancelled).toBe(true);
    expect(n.direction).toBe('');
  });

  it('includes the index in the key so identical departures stay distinct', () => {
    const dep = makeDeparture();
    expect(normaliseDeparture(dep, 0).key).not.toBe(normaliseDeparture(dep, 1).key);
  });
});

describe('extractStops', () => {
  it('reads a flat StopLocation array', () => {
    const stops = extractStops(
      flatLocationResponse([makeStop({ extId: '1' }), makeStop({ extId: '2' })]),
    );
    expect(stops).toHaveLength(2);
  });

  it('unwraps stopLocationOrCoordLocation entries and drops non-stop entries', () => {
    const stops = extractStops({
      stopLocationOrCoordLocation: [
        { StopLocation: makeStop({ extId: '1' }) },
        {}, // a CoordLocation entry, which we ignore
        { StopLocation: makeStop({ extId: '2' }) },
      ],
    });
    expect(stops.map((s) => s.extId)).toEqual(['1', '2']);
  });

  it('returns an empty array when neither shape is present', () => {
    expect(extractStops({})).toEqual([]);
  });
});

describe('searchStops', () => {
  afterEach(() => {
    mock.restore();
  });

  it('returns [] for blank input without hitting the network', async () => {
    const fetchSpy = spyOn(globalThis, 'fetch');
    expect(await searchStops('   ')).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('returns the stops from a location.name response', async () => {
    stubFetch(searchResponse);
    const stops = await searchStops('sorgenfri');
    expect(stops.map((s) => s.name)).toEqual(['Sorgenfri St.', 'Sorgenfri St. (Bus)']);
  });

  it('trims the query before sending it', async () => {
    const fetchSpy = stubFetch(searchResponse);
    await searchStops('  sorgenfri  ');

    const url = String(fetchSpy.mock.calls[0][0]);
    expect(url).toContain('input=sorgenfri');
    expect(url).not.toContain('%20'); // no encoded surrounding whitespace
  });
});

describe('nearbyStops', () => {
  afterEach(() => {
    mock.restore();
  });

  it('sorts stops by distance ascending', async () => {
    stubFetch(nearbyResponse);
    const result = await nearbyStops(55.67, 12.56);
    expect(result.map((s) => s.name)).toEqual(['Nørreport St.', 'Kongens Nytorv (Metro)']);
  });

  it('treats a missing distance as zero rather than dropping the stop', async () => {
    stubFetch(
      locationResponse([
        makeStop({ extId: 'far', name: 'Far', dist: 900 }),
        makeStop({ extId: 'unknown', name: 'Unknown' }),
      ]),
    );
    const result = await nearbyStops(55.67, 12.56);
    expect(result.map((s) => s.name)).toEqual(['Unknown', 'Far']);
  });
});

describe('departureBoardNormalised', () => {
  afterEach(() => {
    mock.restore();
  });

  it('sorts by effective departure time, not scheduled time', async () => {
    // Scheduled 10 min out but 8 min late, vs scheduled 12 min out and on time:
    // effective order is the *second* one first.
    stubFetch({
      Departure: [
        makeDeparture({ name: 'Late train', inMinutes: 10, delayMinutes: 8 }),
        makeDeparture({ name: 'Punctual bus', inMinutes: 12 }),
      ],
    });

    const board = await departureBoardNormalised('8600858');
    expect(board.map((d) => d.name)).toEqual(['Punctual bus', 'Late train']);
  });

  it('normalises the default fixture board', async () => {
    stubFetch(defaultDepartureBoard());
    const board = await departureBoardNormalised('8600858');

    expect(board.map((d) => d.name)).toEqual(['Re 4250', 'Bus 190']);
    expect(board[0].delayMinutes).toBe(0);
    expect(board[1].delayMinutes).toBe(2);
  });

  it('returns [] for a board with no departures', async () => {
    stubFetch(emptyDepartureBoard);
    expect(await departureBoardNormalised('8600858')).toEqual([]);
  });

  it('returns [] when the Departure key is absent entirely', async () => {
    // HAFAS omits empty collections rather than sending [].
    stubFetch({});
    expect(await departureBoardNormalised('8600858')).toEqual([]);
  });
});

describe('fixture typing', () => {
  it('keeps StopLocation fixtures assignable to the model', () => {
    // A compile-time assertion as much as a runtime one: if types.ts and the
    // fixtures diverge, `bun run typecheck` fails before this ever runs.
    const stop: StopLocation = makeStop();
    expect(stop.extId).toBeTruthy();
  });
});
