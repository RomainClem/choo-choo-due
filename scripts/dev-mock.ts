/**
 * Run Expo against the local mock API in a single process tree.
 *
 *   bun run start:mock             # then press 'a' / 'w' as usual
 *   bun run web:mock
 *   bun run android:mock
 *   bun run start:mock -- --clear  # extra flags pass through to `expo start`
 *
 * Prefer `bun run mock:server` in a separate terminal when you want to watch the
 * mock server's request log without Expo's output on top of it.
 */

import { SCENARIOS, startMockServer, type Scenario } from './mock-api-server';

/**
 * Duplicated from `services/rejseplanen/client.ts` on purpose: importing that
 * module here would drag `expo-constants` into a plain Bun process, where it
 * cannot load. `client.test.ts` pins the two literals together.
 */
const DEV_HOST_TOKEN = '__DEV_HOST__';

const EXPO_BIN = './node_modules/.bin/expo';

const requested = process.env.MOCK_SCENARIO ?? 'default';
if (!(requested in SCENARIOS)) {
  console.error(
    `Unknown MOCK_SCENARIO "${requested}". Valid: ${Object.keys(SCENARIOS).join(', ')}`,
  );
  process.exit(1);
}

const mock = startMockServer({ scenario: requested as Scenario });

const child = Bun.spawn([EXPO_BIN, 'start', ...process.argv.slice(2)], {
  // `expo start` is interactive (press 'a', 'w', 'r'), so it needs the real tty.
  stdio: ['inherit', 'inherit', 'inherit'],
  env: {
    ...process.env,
    MOCK_API: '1',
    // These are what actually make mock mode stick: `expoConfig.extra` is not
    // part of Metro's cache key, so a mode switch can be served a stale bundle
    // pointing at the live API with the real key still baked in. EXPO_PUBLIC_*
    // is inlined at transform time and busts the cache. See the comment in
    // services/rejseplanen/client.ts.
    //
    // The host is a token, not an address: no single hostname chosen here is
    // reachable from every client (browser on this machine, phone, emulator —
    // and under WSL2 the LAN IP fails from the host's own browser). client.ts
    // swaps it at runtime for the host the bundle was actually loaded from.
    EXPO_PUBLIC_REJSEPLANEN_BASE_URL: `http://${DEV_HOST_TOKEN}:${mock.port}/api`,
    // Keeps the real key out of a mock-mode bundle entirely.
    EXPO_PUBLIC_REJSEPLANEN_ACCESS_ID: 'mock-access-id',
  },
});

function shutdown(signal: NodeJS.Signals) {
  // Let Expo tear down its own bundler first, then release the port.
  child.kill(signal);
  mock.stop();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

const code = await child.exited;
mock.stop();
process.exit(code);
