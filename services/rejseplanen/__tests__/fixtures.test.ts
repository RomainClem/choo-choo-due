import { describe, expect, it } from 'bun:test';

import {
  FROZEN_NOW,
  defaultDepartureBoard,
  hafasDate,
  hafasTime,
  makeDeparture,
  messyDepartureBoard,
  nearbyResponse,
  parseHafas,
  searchResponse,
  shiftDeparturesToNow,
} from '../__fixtures__';
import { extractStops, normaliseDeparture, parseDateTime } from '../api';

/**
 * The fixtures are load-bearing — every other test trusts them — so they get
 * tested too. A silently wrong fixture is worse than no fixture: it makes the
 * suite green about behaviour that doesn't exist.
 */

describe('parseHafas', () => {
  // __fixtures__/time.ts duplicates parseDateTime to stay dependency-free.
  // This is the guard against the two drifting apart.
  it('agrees with the production parseDateTime', () => {
    const samples: [string, string][] = [
      ['2026-07-26', '14:30:00'],
      ['2026-01-01', '00:00:00'],
      ['2026-12-31', '23:59:59'],
      ['2026-03-29', '02:30:00'], // CET→CEST transition
      ['2026-10-25', '02:30:00'], // CEST→CET transition
    ];
    for (const [date, time] of samples) {
      expect(parseHafas(date, time).getTime(), `${date} ${time}`).toBe(
        parseDateTime(date, time).getTime(),
      );
    }
  });

  it('round-trips through the HAFAS formatters', () => {
    expect(hafasDate(FROZEN_NOW)).toBe('2026-07-26');
    expect(hafasTime(FROZEN_NOW)).toBe('14:30:00');
    expect(parseHafas(hafasDate(FROZEN_NOW), hafasTime(FROZEN_NOW)).getTime()).toBe(
      FROZEN_NOW.getTime(),
    );
  });
});

describe('makeDeparture', () => {
  it('places the scheduled time relative to the frozen clock', () => {
    const dep = makeDeparture({ inMinutes: 3 });
    expect(normaliseDeparture(dep, 0).scheduled.getTime()).toBe(FROZEN_NOW.getTime() + 3 * 60_000);
  });

  it('omits realtime fields entirely when no delay is given', () => {
    const dep = makeDeparture();
    expect(dep.rtDate).toBeUndefined();
    expect(dep.rtTime).toBeUndefined();
    expect(normaliseDeparture(dep, 0).delayMinutes).toBe(0);
  });

  it('encodes a delay as realtime fields the normaliser reads back', () => {
    expect(normaliseDeparture(makeDeparture({ delayMinutes: 4 }), 0).delayMinutes).toBe(4);
    expect(normaliseDeparture(makeDeparture({ delayMinutes: -2 }), 0).delayMinutes).toBe(-2);
  });

  it('rolls the date forward when the offset crosses midnight', () => {
    const dep = makeDeparture({ inMinutes: 10 * 60 }); // 14:30 + 10h = 00:30 next day
    expect(dep.date).toBe('2026-07-27');
    expect(dep.time).toBe('00:30:00');
  });

  it('includes every attribute the schema marks required on Departure', () => {
    const dep = makeDeparture();
    for (const attr of ['name', 'type', 'stop', 'stopid', 'time', 'date'] as const) {
      expect(dep[attr], `Departure.${attr}`).toBeDefined();
    }
    expect(dep.JourneyDetailRef?.ref).toBeTruthy();
  });

  it('lets overrides win over the defaults', () => {
    const dep = makeDeparture({ name: 'Bus 5C', direction: 'Herlev St.', track: undefined });
    expect(dep.name).toBe('Bus 5C');
    expect(dep.direction).toBe('Herlev St.');
    expect(dep.track).toBeUndefined();
  });
});

describe('board fixtures', () => {
  it('keeps the default board in the near future and correctly ordered', () => {
    const normalised = (defaultDepartureBoard().Departure ?? []).map(normaliseDeparture);

    expect(normalised).toHaveLength(2);
    for (const n of normalised) {
      expect(n.when.getTime()).toBeGreaterThan(FROZEN_NOW.getTime());
      // Inside the 120-minute window departureBoard() requests.
      expect(n.when.getTime() - FROZEN_NOW.getTime()).toBeLessThan(120 * 60_000);
    }
    expect(normalised[1].delayMinutes).toBe(2);
  });

  it('covers the cases that are impractical to provoke live', () => {
    const normalised = (messyDepartureBoard().Departure ?? []).map(normaliseDeparture);

    expect(normalised.some((n) => n.cancelled)).toBe(true);
    expect(normalised.some((n) => n.delayMinutes < 0)).toBe(true);
    // Realtime platform change wins over the scheduled one.
    expect(normalised.some((n) => n.track === '5')).toBe(true);
    // A journey crossing midnight, with its delay intact.
    const overnight = normalised.find((n) => n.name === 'Nattog 733');
    expect(overnight?.scheduled.getDate()).toBe(27);
    expect(overnight?.delayMinutes).toBe(20);
  });

  it('exposes multi-Product journeys, which the schema allows', () => {
    const departures = messyDepartureBoard().Departure ?? [];
    expect(departures.some((d) => (d.Product?.length ?? 0) > 1)).toBe(true);
  });
});

describe('stop fixtures', () => {
  it('yields stops from the search response', () => {
    const stops = extractStops(searchResponse);
    expect(stops.map((s) => s.name)).toEqual(['Sorgenfri St.', 'Sorgenfri St. (Bus)']);
  });

  it('returns nearby stops unsorted so sorting can actually be tested', () => {
    const dists = extractStops(nearbyResponse).map((s) => s.dist);
    expect(dists).toEqual([640, 120]);
  });
});

describe('shiftDeparturesToNow', () => {
  const stale = {
    Departure: [
      makeDeparture({ now: new Date(2020, 0, 1, 8, 0, 0), inMinutes: 0, name: 'First' }),
      makeDeparture({ now: new Date(2020, 0, 1, 8, 0, 0), inMinutes: 12, name: 'Second' }),
      makeDeparture({
        now: new Date(2020, 0, 1, 8, 0, 0),
        inMinutes: 30,
        delayMinutes: 6,
        name: 'Third',
      }),
    ],
  };

  it('re-bases the earliest departure onto the target clock', () => {
    const shifted = shiftDeparturesToNow(stale, FROZEN_NOW);
    const first = normaliseDeparture(shifted.Departure[0], 0);
    expect(first.scheduled.getTime()).toBe(FROZEN_NOW.getTime());
  });

  it('preserves the spacing between departures', () => {
    const shifted = shiftDeparturesToNow(stale, FROZEN_NOW);
    const times = shifted.Departure.map((d, i) => normaliseDeparture(d, i).scheduled.getTime());
    expect(times[1] - times[0]).toBe(12 * 60_000);
    expect(times[2] - times[0]).toBe(30 * 60_000);
  });

  it('preserves realtime delays', () => {
    const shifted = shiftDeparturesToNow(stale, FROZEN_NOW);
    expect(normaliseDeparture(shifted.Departure[2], 2).delayMinutes).toBe(6);
  });

  it('does not mutate the input', () => {
    const before = JSON.stringify(stale);
    shiftDeparturesToNow(stale, FROZEN_NOW);
    expect(JSON.stringify(stale)).toBe(before);
  });

  it('passes through a board with nothing to shift', () => {
    expect(shiftDeparturesToNow({ Departure: [] }, FROZEN_NOW).Departure).toEqual([]);
    expect(shiftDeparturesToNow({}, FROZEN_NOW)).toEqual({});
  });
});
