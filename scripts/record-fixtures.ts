/**
 * Record real Rejseplanen API responses to disk as replayable cassettes.
 *
 *   bun run record:fixtures -- --yes
 *
 * Rationale: hand-written fixtures encode what we *believe* the API returns;
 * recorded ones encode what it *does*. Spend a handful of requests once, commit
 * the result, and every test run afterwards is free. Re-record only when the
 * contract test says the API moved.
 *
 * This is the one script in the repo that intentionally spends quota, so it
 * refuses to run without an explicit `--yes` and prints the cost up front.
 * `accessId` is stripped from everything written to disk.
 */

import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const OUT_DIR = join(import.meta.dir, '..', 'services', 'rejseplanen', '__fixtures__', 'recorded');

const ACCESS_ID = process.env.REJSEPLANEN_ACCESS_ID ?? '';
const BASE_URL = process.env.REJSEPLANEN_BASE_URL ?? 'https://www.rejseplanen.dk/api';

interface Recording {
  /** Output filename, without extension. */
  slug: string;
  endpoint: string;
  params: Record<string, string | number>;
  /** Why this cassette exists — copied into the file's `_meta`. */
  note: string;
}

/**
 * Kept deliberately small: `maxJourneys`/`maxNo` are capped so cassettes stay
 * reviewable in a diff, and the set covers every endpoint the app calls.
 */
const RECORDINGS: Recording[] = [
  {
    slug: 'location-name',
    endpoint: 'location.name',
    params: { input: 'Sorgenfri' },
    note: 'Autocomplete search — the flow behind the "sorgenfri returns nothing" bug.',
  },
  {
    slug: 'location-nearbystops',
    endpoint: 'location.nearbystops',
    params: { originCoordLat: 55.6761, originCoordLong: 12.5683, maxNo: 5 },
    note: 'Stops near Copenhagen city centre, with dist attributes.',
  },
  {
    slug: 'departure-board-small-stop',
    endpoint: 'departureBoard',
    params: { id: '8600858', duration: 60, maxJourneys: 5 },
    note: 'Sorgenfri St. — a quiet suburban S-train stop.',
  },
  {
    slug: 'departure-board-large-station',
    endpoint: 'departureBoard',
    params: { id: '8600626', duration: 30, maxJourneys: 8 },
    note: 'København H — many products, platforms and realtime deviations.',
  },
];

function buildUrl({ endpoint, params }: Recording): string {
  const query = new URLSearchParams({ accessId: ACCESS_ID, format: 'json' });
  for (const [k, v] of Object.entries(params)) query.set(k, String(v));
  return `${BASE_URL}/${endpoint}?${query.toString()}`;
}

/** The URL as recorded: same shape, credentials removed. */
function redactUrl(url: string): string {
  return url.replace(/accessId=[^&]*/, 'accessId=REDACTED');
}

/** Belt-and-braces: scrub the key from response bodies that echo the request. */
function redactBody(json: unknown): unknown {
  if (!ACCESS_ID) return json;
  const text = JSON.stringify(json).split(ACCESS_ID).join('REDACTED');
  return JSON.parse(text) as unknown;
}

async function main(): Promise<void> {
  if (!process.argv.includes('--yes')) {
    console.error(
      `This spends ${RECORDINGS.length} live API requests from your monthly quota.\n` +
        'Re-run with --yes to confirm:\n\n' +
        '  bun run record:fixtures -- --yes\n',
    );
    process.exit(1);
  }

  if (!ACCESS_ID) {
    console.error('REJSEPLANEN_ACCESS_ID is not set. Copy .env.example to .env and add your key.');
    process.exit(1);
  }

  await mkdir(OUT_DIR, { recursive: true });

  // Recorded at wall-clock time on purpose: cassettes are re-based onto the
  // frozen test clock at replay time by `shiftDeparturesToNow`.
  const recordedAt = new Date().toISOString();
  let failures = 0;

  for (const recording of RECORDINGS) {
    const url = buildUrl(recording);
    process.stdout.write(`→ ${recording.endpoint} … `);

    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      const json: unknown = await res.json();

      const body = redactBody(json) as Record<string, unknown>;
      if (typeof body === 'object' && body !== null && 'errorCode' in body) {
        console.log(`API error ${String(body.errorCode)} — saving anyway (a useful fixture too)`);
      } else if (!res.ok) {
        console.log(`HTTP ${res.status} — saving anyway`);
      } else {
        console.log('ok');
      }

      const payload = {
        _meta: {
          note: recording.note,
          endpoint: recording.endpoint,
          params: recording.params,
          url: redactUrl(url),
          httpStatus: res.status,
          recordedAt,
        },
        ...body,
      };
      await Bun.write(
        join(OUT_DIR, `${recording.slug}.json`),
        JSON.stringify(payload, null, 2) + '\n',
      );
    } catch (err) {
      failures += 1;
      console.log(`failed: ${(err as Error).message}`);
    }
  }

  console.log(`\nWrote cassettes to ${OUT_DIR}`);
  console.log('Review the diff (check for leaked credentials), then commit.');
  if (failures > 0) process.exit(1);
}

await main();
