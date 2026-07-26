# Recorded cassettes

Verbatim Rejseplanen API responses, captured once and replayed forever.

## Why

Hand-written fixtures encode what we _believe_ the API returns. Cassettes encode
what it _does_ — including the 40-odd `Departure` attributes the app never reads
and would never think to invent. They cost a handful of requests once, then
nothing.

## Recording

```sh
bun run record:fixtures -- --yes    # needs REJSEPLANEN_ACCESS_ID in .env
```

Costs one request per cassette (currently 4). `accessId` is stripped from both
the stored URL and the response body — **still skim the diff before committing.**

## Replaying

`__tests__/replay.test.ts` picks up every `*.json` here automatically and asserts
our parsers survive real payloads. Drop a new cassette in and it's covered; the
test skips itself when the directory is empty, so a fresh clone is never red.

Timestamps inside a cassette are stale by design. Re-base them onto the frozen
test clock before asserting on anything time-relative:

```ts
import { shiftDeparturesToNow } from '../__fixtures__/time';

const board = shiftDeparturesToNow(cassette, FROZEN_NOW);
```

## Which fixtures should I use?

- **Curated factories** (`../departures.ts`, `../stops.ts`) — the default. Small,
  readable, and you control every field. Use these for unit tests and E2E.
- **Cassettes** (here) — realism checks and reproducing "but it works with my
  fake data" bugs. Too large and too noisy for everyday assertions.

## Staleness

These files are a snapshot of a v2.53 HAFAS proxy. They will not notice the API
changing — that is what `bun run test:contract` is for. Re-record when it fails.
