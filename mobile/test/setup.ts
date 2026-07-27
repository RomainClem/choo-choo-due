import { mock } from 'bun:test';

/**
 * Bun test preload (see `bunfig.toml`).
 *
 * Two jobs:
 *  1. Mock `expo-constants` — it pulls in React Native internals bun's test
 *     runtime cannot load, and `client.ts` reads it at module-evaluation time,
 *     so the mock has to be registered here rather than inside a test file.
 *  2. Make the network **fail closed**. A test that forgets to stub `fetch`
 *     should fail loudly instead of quietly reaching for the real API and
 *     spending a request from the monthly quota.
 *
 * `RUN_CONTRACT=1` flips both: real credentials, real network. That's the only
 * mode in the whole suite allowed to touch the live API.
 */

/** True only for the opt-in contract test (`bun run test:contract`). */
export const isContractRun = process.env.RUN_CONTRACT === '1';

/** The untouched `fetch`, captured before the guard replaces it. */
export const realFetch: typeof fetch = globalThis.fetch.bind(globalThis);

const DEFAULT_BASE_URL = 'https://www.rejseplanen.dk/api';

mock.module('expo-constants', () => ({
  default: {
    expoConfig: {
      extra: isContractRun
        ? {
            rejseplanenAccessId: process.env.REJSEPLANEN_ACCESS_ID ?? '',
            rejseplanenBaseUrl: process.env.REJSEPLANEN_BASE_URL ?? DEFAULT_BASE_URL,
          }
        : {
            // Unroutable-by-design host: even if the guard below were bypassed,
            // no request could reach the real API.
            rejseplanenAccessId: 'test-access-id',
            rejseplanenBaseUrl: 'https://api.test.local/api',
          },
    },
  },
}));

if (!isContractRun) {
  globalThis.fetch = ((input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    throw new Error(
      `Unmocked fetch in a unit test: ${url}\n` +
        'Stub it with `spyOn(globalThis, "fetch").mockResolvedValue(...)`, or test the ' +
        'pure function directly. Live API calls are only allowed via `bun run test:contract`.',
    );
  }) as unknown as typeof fetch;
}
