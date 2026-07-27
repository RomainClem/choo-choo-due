/**
 * Stop / location fixtures for the `location.*` services.
 *
 * Every stop carries the three attributes the schema marks required
 * (`id`, `extId`, `name`) plus coordinates, so a fixture is never *less*
 * complete than a real payload.
 */

import type { LocationResponse, NearbyStopsResponse, StopLocation } from '../types';

/** Build a stop, overriding whatever the test cares about. */
export function makeStop(overrides: Partial<StopLocation> = {}): StopLocation {
  const name = overrides.name ?? 'Sorgenfri St.';
  const extId = overrides.extId ?? '8600858';
  return {
    id: `A=1@O=${name}@X=12500000@Y=55790000@U=86@L=${extId}@`,
    extId,
    name,
    lat: 55.790123,
    lon: 12.500456,
    ...overrides,
  };
}

/** Wrap stops in the mixed `stopLocationOrCoordLocation` envelope the API uses. */
export function locationResponse(stops: StopLocation[]): LocationResponse {
  return { stopLocationOrCoordLocation: stops.map((StopLocation) => ({ StopLocation })) };
}

/**
 * Wrap stops in the flat `StopLocation` array some deployments return instead.
 * Kept as a first-class fixture because `extractStops` supports both shapes and
 * the tolerant path deserves coverage.
 */
export function flatLocationResponse(stops: StopLocation[]): LocationResponse {
  return { StopLocation: stops };
}

/** The canonical stop used across the suite. */
export const SORGENFRI = makeStop({
  extId: '8600858',
  name: 'Sorgenfri St.',
  lat: 55.790123,
  lon: 12.500456,
});

/**
 * The `SavedStop` projection the zustand store persists — id, extId and name
 * only. Structural on purpose, so fixtures keep no dependency on `store/`.
 */
export function savedStop(stop: StopLocation): Pick<StopLocation, 'id' | 'extId' | 'name'> {
  return { id: stop.id, extId: stop.extId, name: stop.name };
}

/** `SORGENFRI` as it appears in persisted state. */
export const SAVED_SORGENFRI = savedStop(SORGENFRI);

/** `location.name` — autocomplete search for "sorgenfri". */
export const searchResponse: LocationResponse = locationResponse([
  { ...SORGENFRI, weight: 19750 },
  makeStop({
    extId: '8600859',
    name: 'Sorgenfri St. (Bus)',
    lat: 55.790501,
    lon: 12.501001,
    weight: 12010,
  }),
]);

/** A search that legitimately matches nothing. */
export const emptySearchResponse: LocationResponse = locationResponse([]);

/**
 * `location.nearbystops` — stops around a coordinate, with distances.
 * Deliberately **not** pre-sorted: `nearbyStops` promises nearest-first, so the
 * fixture must be able to prove it actually sorts.
 */
export const nearbyResponse: NearbyStopsResponse = locationResponse([
  makeStop({
    extId: '8600703',
    name: 'Kongens Nytorv (Metro)',
    lat: 55.68,
    lon: 12.585,
    dist: 640,
  }),
  makeStop({ extId: '8600646', name: 'Nørreport St.', lat: 55.683, lon: 12.571, dist: 120 }),
]);
