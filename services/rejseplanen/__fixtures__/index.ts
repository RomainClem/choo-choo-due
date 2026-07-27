/**
 * Canned Rejseplanen API 2.0 responses — the single source of mock data for
 * **both** test suites (`bun test` and Playwright).
 *
 * Why one shared module: fixtures duplicated per-suite drift apart, and the
 * moment they drift you have two different beliefs about what the API returns.
 * Everything here is typed against `../types.ts`, so a model change that
 * invalidates a fixture is a compile error rather than a runtime surprise.
 *
 * Rules of the house:
 *  - Never hardcode a timestamp — build it from `FROZEN_NOW` (see `./time.ts`).
 *  - Prefer factories with overrides over more constants.
 *  - Keep fixtures at least as complete and as ugly as production payloads.
 *  - No runtime imports beyond this directory: `e2e/` loads this from plain
 *    Node, where importing `client.ts` (→ `expo-constants`) would throw.
 */

export * from './departures';
export * from './errors';
export * from './stops';
export * from './time';
