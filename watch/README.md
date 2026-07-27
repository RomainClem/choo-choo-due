# next-train — watch

A standalone Wear OS app for a Pixel Watch 3: remember one station, show the next trains.

It calls the [Rejseplanen Labs API 2.0](https://labs.rejseplanen.dk) **directly**. There is no
Wearable Data Layer bridge and no phone-side component — the watch works with the phone off or
out of range, and `../mobile` knows nothing about it.

## ⚠️ You cannot build this locally on an ARM machine

Google ships **no `linux/aarch64` build of `aapt2`, `adb` or `zipalign`**
([b/227219818](https://issuetracker.google.com/issues/227219818)). This repo's dev machine is
Windows-on-ARM, so inside WSL those binaries are x86-64 and simply will not execute.

That shapes the whole project:

| Task | Where it runs |
| --- | --- |
| `./gradlew checkLocal` — unit tests + Kotlin type-checking | **Locally**, natively, no emulation |
| `./gradlew :app:assembleDebug`, `:app:lintDebug` | **CI only** (`.github/workflows/watch.yml`) |

The wall is precisely at resource *linking*. Everything up to and including `compileDebugKotlin`
is pure JVM work and runs fine, so a local `checkLocal` still catches most mistakes — including
every Compose API misuse.

This is also why the build is split in two modules:

- **`core/`** — plain Kotlin/JVM. HAFAS models, parsing, normalisation, HTTP client. No Android
  plugin, so it builds and tests anywhere. This is where the port of
  `../mobile/services/rejseplanen/` lives, and it is the code most worth testing.
- **`app/`** — the Wear/Compose module. Needs the Android toolchain.

## Getting an APK onto the watch

1. Push, and let the **Wear OS** workflow run.
2. Download the `next-train-watch-debug` artifact from the run and unzip it.
3. From **Windows** (where `adb.exe` runs under emulation — WSL's `adb` cannot execute):
   ```powershell
   adb pair <watch-ip>:<pairing-port>     # 6-digit code from the watch
   adb connect <watch-ip>:5555            # note: a DIFFERENT port
   adb install -r app-debug.apk
   ```

On the watch, enable ADB via Settings → System → About → tap **Build number** 7×, then
Developer options → **ADB debugging** and **Wireless debugging**. Wireless is the only option:
the charging dock is pogo pins with no data lines. Expect to re-pair after the watch sleeps or
roams.

## Configuration

Copy `local.properties.example` to `local.properties` (git-ignored) and set at least
`rejseplanen.accessId`. In CI the same values come from `secrets.REJSEPLANEN_ACCESS_ID` and
`vars.REJSEPLANEN_DEFAULT_STOP_*`; when they are absent the build still succeeds and the app
reports a missing key at runtime rather than failing to compile.

`rejseplanen.defaultStopExtId` / `defaultStopName` seed the favourite at build time, so your own
build opens straight onto your station instead of the picker.

### Developing against the mock server

Set `rejseplanen.debugBaseUrl` and **debug builds cannot spend quota** — the access id is
swapped for a dummy in the same branch, exactly as `../mobile/scripts/dev-mock.ts` does for Expo.
Release builds always use the live API over HTTPS.

```bash
cd ../mobile && bun run mock:server     # serves the shared fixtures on :8100
```

Reach it either way:

- `adb reverse tcp:8100 tcp:8100`, then `rejseplanen.debugBaseUrl=http://localhost:8100/api`.
  Preferred — no IP baked into the build, no firewall involved. Re-run after each reconnect.
- Straight at the LAN address, e.g. `http://192.168.0.98:8100/api`. Works because `.wslconfig`
  sets `networkingMode=Mirrored`, but mirrored mode routes inbound through the Hyper-V firewall;
  if it will not connect, from an elevated PowerShell:
  ```powershell
  New-NetFirewallRule -DisplayName "WSL mock API 8100" -Direction Inbound -Protocol TCP -LocalPort 8100 -Action Allow
  ```
  The address is DHCP — re-check with `hostname -I`.

Cleartext HTTP is permitted only in the debug source set
(`app/src/debug/res/xml/network_security_config.xml`); release builds stay HTTPS-only.

Switch scenarios at `http://localhost:8100/__mock` with the app running — no rebuild. `quota`
is the one worth exercising: it returns **HTTP 200** with `errorCode: API_QUOTA`, which is the
failure that actually happens in production and the reason the client checks the body, not just
the status.

## Toolchain

- JDK 17+ (21 locally and in CI)
- AGP 9.3.0, Gradle 9.6.1, Kotlin 2.4.0, `compileSdk` 36, `minSdk` 33, `targetSdk` 36
- Wear Compose Material3 1.6.2 — M3, not the superseded `compose-material`

Two AGP 9 gotchas that most tutorials predate:

- **Built-in Kotlin is mandatory.** Applying `org.jetbrains.kotlin.android` fails with a
  `BaseExtension` cast error under the new DSL, so `app/build.gradle.kts` applies no Kotlin
  plugin. (`core/` is a JVM module and still uses `org.jetbrains.kotlin.jvm` normally.)
- **No `jvmToolchain(17)`.** It makes Gradle hunt for a JDK 17 *installation* and fail on a
  JDK-21-only machine. Java 17 bytecode is targeted via `release`/`jvmTarget` instead.

`lifecycle` is pinned to 2.10.0: 2.11.0 demands `compileSdk` 37, and API 37 ships as
minor-versioned platforms, for a watch that runs API 36.

## Relationship to the phone app

`core/` is a port of `../mobile/services/rejseplanen/`, and the two must be changed together.
Three divergences are deliberate and commented in the source:

| | mobile | watch |
| --- | --- | --- |
| Time zone | device-local | pinned `Europe/Copenhagen` |
| Hour overflow (`25:10`) | normalised by JS `Date` | handled explicitly; `LocalTime.parse` would throw |
| Unparseable row | rendered with a zeroed delay | dropped |
| Refresh interval | 30s | 60s — one quota, two clients |
| `maxJourneys` | 30 | 10 |

`../.github/workflows/contract.yml` catches the API changing under *both* clients. Nothing
catches the two implementations drifting from each other except the tests in
`core/src/test/` — which is why they mirror `mobile/services/rejseplanen/__tests__/api.test.ts`
assertion for assertion.

## Not built yet

Worth their own issues, in rough value order: a **Tile** showing the next two departures on a
watch-face swipe (arguably more useful than the app itself, but a separate ProtoLayout rendering
model); **ambient mode** so the board survives a wrist-drop on the platform; a **complication**;
and a small cache so a cold start with no network shows something stale-but-labelled.
