/**
 * Departure-board fixtures.
 *
 * Times are always expressed *relative to a frozen now* (see `./time.ts`) so
 * "the next train is in 3 minutes" stays true forever. Never hardcode a date
 * here — freeze the clock in the test instead.
 *
 * Defaults include the attributes the XSD marks required on `Departure`
 * (`name`, `type`, `stop`, `stopid`, `time`, `date`) and its required
 * `JourneyDetailRef` child, so mocks are never more forgiving than production.
 */

import type { Departure, DepartureBoardResponse } from '../types';
import { FROZEN_NOW, hafasDate, hafasTime, plusMinutes } from './time';

/**
 * Everything on `Departure`, plus the relative-time shorthands.
 *
 * Prefer `inMinutes` / `delayMinutes` over raw `date` / `time` — that's what
 * keeps fixtures from rotting. Raw fields are still accepted (they override the
 * computed ones) so tests can inject malformed input on purpose.
 */
export interface DepartureSpec extends Partial<Departure> {
  /** Minutes from `now` until the **scheduled** departure. Default 3. */
  inMinutes?: number;
  /**
   * Realtime offset in minutes: positive = late, negative = early.
   * Omit entirely to model a departure with **no realtime data** (no `rt*`
   * fields), which is a distinct and commonly mishandled case.
   */
  delayMinutes?: number;
  /** The clock this departure is relative to. Default `FROZEN_NOW`. */
  now?: Date;
}

/** Build one departure relative to a frozen clock. */
export function makeDeparture(spec: DepartureSpec = {}): Departure {
  const { inMinutes = 3, delayMinutes, now = FROZEN_NOW, ...overrides } = spec;

  const scheduled = plusMinutes(now, inMinutes);
  const name = overrides.name ?? 'Re 4250';
  const stop = overrides.stop ?? 'Sorgenfri St.';

  const departure: Departure = {
    name,
    type: 'ST',
    stop,
    stopid: `A=1@O=${stop}@L=8600858@`,
    stopExtId: '8600858',
    direction: 'København H',
    date: hafasDate(scheduled),
    time: hafasTime(scheduled),
    track: '1',
    JourneyDetailRef: { ref: `1|123456|0|86|${hafasDate(scheduled).replace(/-/g, '')}` },
    Product: [{ name, catOut: 'RE', catOutL: 'Regionaltog', line: name.split(' ')[1] }],
    ...overrides,
  };

  // An explicit rt* override wins over the shorthand.
  const rtOverridden = overrides.rtDate !== undefined || overrides.rtTime !== undefined;
  if (delayMinutes !== undefined && !rtOverridden) {
    const realtime = plusMinutes(scheduled, delayMinutes);
    departure.rtDate = hafasDate(realtime);
    departure.rtTime = hafasTime(realtime);
  }

  return departure;
}

/** Wrap departures in a board response, sorted the way the API returns them. */
export function departureBoard(specs: DepartureSpec[]): DepartureBoardResponse {
  return { Departure: specs.map((spec) => makeDeparture(spec)) };
}

/**
 * The default board: one train without realtime data, one bus running 2 min
 * late. Two rows, so `toHaveCount(2)` in the E2E suite stays meaningful.
 */
export function defaultDepartureBoard(now: Date = FROZEN_NOW): DepartureBoardResponse {
  return departureBoard([
    { now, inMinutes: 3, name: 'Re 4250', direction: 'København H', track: '1' },
    {
      now,
      inMinutes: 7,
      delayMinutes: 2,
      name: 'Bus 190',
      type: 'ST',
      direction: 'Holte St.',
      track: undefined,
      Product: [{ name: 'Bus 190', catOut: 'BUS', catOutL: 'Bus', line: '190' }],
    },
  ]);
}

/**
 * The messy board: the cases that are expensive or impossible to provoke
 * against the live API — a cancellation, an early departure, a realtime
 * platform change, a service crossing midnight, and a multi-`Product` journey
 * (the schema allows `maxOccurs="unbounded"`).
 */
export function messyDepartureBoard(now: Date = FROZEN_NOW): DepartureBoardResponse {
  return departureBoard([
    { now, inMinutes: 2, name: 'Bus 300S', direction: 'Gladsaxe Trafikplads', cancelled: true },
    { now, inMinutes: 5, delayMinutes: -2, name: 'Re 2210', direction: 'Nykøbing F' },
    { now, inMinutes: 11, delayMinutes: 4, name: 'Re 4260', track: '3', rtTrack: '5' },
    {
      now,
      // Far enough out to roll past midnight from any FROZEN_NOW afternoon.
      inMinutes: 9 * 60 + 45,
      delayMinutes: 20,
      name: 'Nattog 733',
      direction: 'Aalborg',
    },
    {
      now,
      inMinutes: 14,
      name: 'IC 1234',
      partCancelled: true,
      Product: [
        { name: 'IC 1234', catOut: 'IC', catOutL: 'InterCity', line: '1234' },
        { name: 'IC 934', catOut: 'IC', catOutL: 'InterCity', line: '934' },
      ],
    },
  ]);
}

/** A stop with no scheduled departures. */
export const emptyDepartureBoard: DepartureBoardResponse = { Departure: [] };

/**
 * A board response missing the `Departure` key entirely — HAFAS omits empty
 * collections rather than sending `[]`, which is a different code path.
 */
export const absentDepartureBoard: DepartureBoardResponse = {};
