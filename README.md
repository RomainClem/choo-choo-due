# next-train

A React Native (Expo, Bun) app that shows live departures ("next train") for stops in
Denmark, using the [Rejseplanen Labs API 2.0](https://labs.rejseplanen.dk) (HAFAS ReST).

Search stops by name or GPS, save favorites, and watch live departure times count down.
A native **Wear OS** companion (Data Layer sync) is planned for a later phase.

## Setup

1. Install dependencies:
   ```bash
   bun install
   ```
2. Add your API key. Register at [labs.rejseplanen.dk](https://labs.rejseplanen.dk), then:
   ```bash
   cp .env.example .env
   # edit .env and set REJSEPLANEN_ACCESS_ID
   ```
3. Start the app:
   ```bash
   bun run start        # then press 'a' for Android, 'w' for web
   ```

## Two dev modes

The access key has a limited monthly quota, so day-to-day development runs
against a local mock API instead.

```bash
bun run start        # live API — spends quota
bun run start:mock   # local mock server — spends nothing

bun run web:mock     # same, straight to web
bun run android:mock
bun run ios:mock
bun run mock:server  # mock server alone, e.g. in a second terminal
```

`start:mock` runs `scripts/mock-api-server.ts` alongside Expo and points the app
at it. The app itself has no idea: there's **no mock branch in the bundle**, just a
different base URL, so the real `client.ts` still does the fetching, error handling
and parsing — and a mocked build can't ship by accident. The server reuses the test
fixtures, so dev and tests agree on what the API looks like.

Unlike the tests it runs on a **live clock**: departures are anchored to server
start, so they genuinely count down and roll off the board.

### Switching behaviour while the app is running

Open **http://localhost:8100/\_\_mock** and click a scenario, then pull-to-refresh.
No restart:

| Scenario  | What you get                                            |
| --------- | ------------------------------------------------------- |
| `default` | Healthy API, a live timetable that counts down          |
| `messy`   | Cancellations, early running, realtime platform changes |
| `empty`   | No stops found, no departures — the empty states        |
| `quota`   | HTTP 200 with `errorCode: API_QUOTA` — the real failure |
| `error`   | HTTP 500 on every endpoint                              |
| `slow`    | Healthy, but 3s latency — for checking spinners         |

Also scriptable: `curl "localhost:8100/__mock/scenario?name=quota"`. Start in a
given scenario with `MOCK_SCENARIO=messy bun run start:mock`.

The server logs every request it serves, which doubles as your proof that mock
mode is actually engaged — **silence means the app is talking to something else.**

### Why `EXPO_PUBLIC_*` and not just `app.config.ts`

Mock mode sets `EXPO_PUBLIC_REJSEPLANEN_BASE_URL` rather than relying on
`expoConfig.extra`. `extra` is _not_ part of Metro's cache key, so switching modes
can be served a cached bundle with the previous API — and the real key — still
inlined. That failure is silent and spends quota. `EXPO_PUBLIC_*` values are
inlined at transform time, so changing one invalidates the cache.

If you ever suspect a stale bundle, `bun run start -- --clear`.

### How each client finds the mock server

Mock mode doesn't bake a hostname into the bundle — no single choice works for
every client (`localhost` fails from a phone; the LAN IP fails from the dev
machine's own browser under WSL2, which can't hairpin into a Linux-bound port
through its own LAN address). Instead the URL carries a `__DEV_HOST__` token
that `client.ts` resolves at runtime to the host the bundle itself was loaded
from — `window.location.hostname` on web, Expo's `hostUri` on devices. If that
host delivered the bundle, it reaches the mock server too.

For phones and emulators, machine and device must be on the same network.

### On web builds and the API key

`bun run build:web` inlines `REJSEPLANEN_ACCESS_ID` into the JS bundle in
plaintext — unavoidable for a client-side app calling a keyed API, and a good
reason to front the real API with a proxy before shipping web (see Notes below).
`dist/` is git-ignored, but don't publish it as-is.

## Sanity-check the API key

```bash
curl "https://www.rejseplanen.dk/api/location.name?input=Odense&format=json&accessId=$REJSEPLANEN_ACCESS_ID"
```

## Project structure

- `app/(tabs)/` — screens: `index` (Departures), `search`, `favorites` (expo-router).
- `services/rejseplanen/` — framework-agnostic API client (`client`, `api`, `types`).
- `services/rejseplanen/__fixtures__/` — the single source of mock data, shared by both test suites.
- `hooks/use-rejseplanen.ts` — React Query hooks (departure board auto-refreshes every 30s).
- `store/stops.ts` — zustand store (favorites + selected stop) persisted via AsyncStorage.

## Testing

The access key has a limited monthly quota, so **no test touches the live API**.

```bash
bun run test          # unit tests (bun) — fixtures only
bun run test:e2e      # Playwright E2E against the web export — network fully mocked
bun run test:contract # opt-in, spends ~3 real requests (see below)
```

### How the mocking works

**Fixtures live in one place.** `services/rejseplanen/__fixtures__/` is imported by
the unit tests _and_ by `e2e/fixtures.ts`, so the two suites can't drift into
different beliefs about what the API returns. Everything is typed against
`services/rejseplanen/types.ts`, so a model change that invalidates a fixture is a
compile error. Prefer the factories (`makeDeparture`, `makeStop`) with overrides
over adding more constants.

**Mock the boundary, not our own modules.** Unit tests stub `fetch`; E2E
intercepts at the network layer. Nothing mocks `api.ts` — mocking the module
under test means no longer testing it. Pure functions (`parseDateTime`,
`normaliseDeparture`, `extractStops`) take plain objects and need no mocking at all.

**Both layers fail closed.** `test/setup.ts` replaces `fetch` with a thrower, so a
test that forgets to stub it fails loudly instead of quietly spending quota.
`mockApi` in `e2e/helpers.ts` routes _every_ request: mocked endpoints are served,
the local bundle passes through, and anything else is aborted. Neither layer is an
allowlist by hostname, so changing `REJSEPLANEN_BASE_URL` or adding an endpoint
can't silently leak a real request.

**Time is frozen.** Departure boards are inherently relative ("in 3 minutes"), so
fixtures are generated as offsets from `FROZEN_NOW` and never hardcode a
timestamp — absolute dates rot into the past and turn `3′` into `now`. Unit tests
pin the clock with `setSystemTime`; E2E uses `page.clock.setFixedTime`. Both suites
run under `TZ=Europe/Copenhagen` (and Playwright pins `timezoneId`) because HAFAS
times carry no timezone.

**Fixtures are as complete as production.** Defaults include the attributes
`rejseplanens-api.xml` marks required (`name`, `type`, `stop`, `stopid`, `time`,
`date`, `JourneyDetailRef`) even though the app ignores most of them — a mock
that's more forgiving than the real API hides bugs. `messyDepartureBoard()` covers
what's impractical to provoke live: cancellations, early running, realtime platform
changes, midnight crossings, multi-`Product` journeys.

### Recorded cassettes

Hand-written fixtures encode what we _believe_ the API returns. To capture what it
_does_, record once and replay forever:

```bash
bun run record:fixtures -- --yes   # spends one request per cassette (4 today)
```

Cassettes land in `__fixtures__/recorded/` with `accessId` stripped.
`__tests__/replay.test.ts` picks them up automatically and asserts our parsers
survive real payloads; it skips when the directory is empty, so a fresh clone is
never red. See [the cassette README](services/rejseplanen/__fixtures__/recorded/README.md).

### Contract test

Mocks can't notice the API changing underneath them. `__tests__/contract.test.ts`
buys that back for ~3 requests — the only test allowed to call the live API:

```bash
bun run test:contract   # needs REJSEPLANEN_ACCESS_ID
```

Skipped by default and deliberately **not** part of CI; `.github/workflows/contract.yml`
runs it monthly and on demand. When it fails, re-record the cassettes and update
`types.ts` and the fixtures to match.

## Notes

- **Web target**: the HAFAS API may not send CORS headers, so browser `fetch` can fail.
  If so, front it with an Expo Router API route or a small proxy that injects `accessId`.
- **Wear OS** (future): requires `expo prebuild` + a native Kotlin/Compose watch module using
  the Wearable Data Layer, bridged with `react-native-wear-connectivity`. Not in Expo Go.
