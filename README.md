# next-train

Live departures ("next train") for stops in Denmark, using the
[Rejseplanen Labs API 2.0](https://labs.rejseplanen.dk) (HAFAS ReST).

Two independent clients live in this repo:

| Directory | What it is                                                                   | Docs                                 |
| --------- | ---------------------------------------------------------------------------- | ------------------------------------ |
| `mobile/` | React Native app (Expo, Bun). Search by name or GPS, favourites, live board. | [mobile/README.md](mobile/README.md) |
| `watch/`  | Native Wear OS app (Kotlin + Compose) for a Pixel Watch 3.                   | [watch/README.md](watch/README.md)   |

They share no code. The watch app is **standalone**: it calls Rejseplanen directly rather than
syncing through the phone over the Wearable Data Layer, so it works with the phone off or out of
range. What it does share is the API contract — `rejseplanens-api.xml` (HAFAS proxy v2.53) is the
schema of record for both, and `mobile/services/rejseplanen/` is the reference implementation the
Kotlin client is ported from.

## The API key

Register at [labs.rejseplanen.dk](https://labs.rejseplanen.dk). Each project reads the key from
its own git-ignored file — `mobile/.env` (see `mobile/.env.example`) and, later,
`watch/local.properties`.

Sanity-check a key:

```bash
curl "https://www.rejseplanen.dk/api/location.name?input=Odense&format=json&accessId=$REJSEPLANEN_ACCESS_ID"
```

**The key has a limited monthly quota, and both clients draw on it.** The rule for the whole repo
is that no test and no routine development touches the live API: `mobile/scripts/mock-api-server.ts`
replays the shared fixtures on a live clock, and the watch app points at the same server during
development. The one exception is `mobile`'s contract test, which spends ~3 requests a month to
notice the API changing under the mocks.

## Repo-level commands

Formatting and git hooks are owned by the root package so they cover `README.md` and
`.github/` too, not just `mobile/`:

```bash
bun install          # root: prettier + lefthook, and installs the git hooks
bun run format       # prettier over the whole repo
bun run format:check
```

Everything else runs inside its own project — `cd mobile` or `cd watch`. There is no workspace
linking the two; the root package deliberately holds nothing but the shared tooling.

Note that the watch app **cannot be built on an ARM machine** — Google ships no `linux/aarch64`
`aapt2` — so its APK comes out of CI. `watch/README.md` explains what does still run locally and
how to get the build onto the watch.

## Licence

[MIT](LICENSE).
