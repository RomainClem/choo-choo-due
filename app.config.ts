import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Dynamic Expo config. Expo passes the resolved `app.json` as `config`; we
 * extend it so we can read secrets (the Rejseplanen API 2.0 `accessId`) from
 * the environment at build/start time and surface them via `expoConfig.extra`.
 *
 * Set REJSEPLANEN_ACCESS_ID in a git-ignored `.env` (see `.env.example`).
 *
 * Two dev modes, selected here rather than in app code — nothing mock-related
 * ships in the bundle, and the app itself never knows the difference:
 *
 *   bun run start        → the live API, spends quota
 *   bun run start:mock   → the local mock server (`scripts/mock-api-server.ts`)
 *
 * `MOCK_API=1` only redirects the base URL, so the real `client.ts` still does
 * the fetching, error handling and parsing.
 */

const LIVE_BASE_URL = 'https://www.rejseplanen.dk/api';
const MOCK_PORT = process.env.MOCK_API_PORT ?? '8100';

/**
 * Hostname placeholder in the mock base URL, resolved at runtime by
 * `services/rejseplanen/client.ts` to the host the bundle was loaded from —
 * `localhost` for a browser on this machine, the LAN IP for a phone. No host
 * chosen here works for both (under WSL2 the LAN IP is unreachable even from
 * the dev machine's own browser). Duplicated from `client.ts` on purpose: the
 * Expo config is loaded by Node and must not import `expo-constants`;
 * `client.test.ts` pins the two literals together.
 */
const DEV_HOST_TOKEN = '__DEV_HOST__';

function resolveApi(): { accessId: string; baseUrl: string } {
  // An explicit REJSEPLANEN_BASE_URL always wins — e.g. pointing at a proxy.
  if (process.env.MOCK_API === '1' && !process.env.REJSEPLANEN_BASE_URL) {
    const baseUrl = `http://${DEV_HOST_TOKEN}:${MOCK_PORT}/api`;
    console.log(`\x1b[33m[app.config] MOCK_API=1 → ${baseUrl} (no live requests)\x1b[0m`);
    return { accessId: 'mock-access-id', baseUrl };
  }

  return {
    accessId: process.env.REJSEPLANEN_ACCESS_ID ?? '',
    // Host your key is provisioned for. Verify with the curl in the README.
    baseUrl: process.env.REJSEPLANEN_BASE_URL ?? LIVE_BASE_URL,
  };
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const api = resolveApi();

  return {
    ...config,
    name: config.name ?? 'next-train-bun',
    slug: config.slug ?? 'next-train-bun',
    plugins: [...(config.plugins ?? []), 'expo-location'],
    extra: {
      ...config.extra,
      rejseplanenAccessId: api.accessId,
      rejseplanenBaseUrl: api.baseUrl,
    },
  };
};
