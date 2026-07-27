/**
 * A local stand-in for the Rejseplanen Labs API 2.0, for developing without
 * spending quota.
 *
 *   bun run mock:server          # standalone, in its own terminal
 *   bun run start:mock           # server + Expo together
 *
 * Design note: this is a *server*, not an in-app mock. The app talks to it over
 * real HTTP via the existing `REJSEPLANEN_BASE_URL` override, so
 *   - no mock code enters the app bundle (a mocked build can't ship by accident),
 *   - the real `client.ts` path runs: query building, HTTP statuses, JSON
 *     parsing, HAFAS `errorCode` handling, React Query retries and error UI.
 *
 * It reuses the test fixtures (`services/rejseplanen/__fixtures__`) so dev and
 * tests agree on what the API looks like, with one deliberate difference: tests
 * freeze the clock, dev runs live so departures actually count down.
 */

import { networkInterfaces } from 'node:os';

import {
  emptyDepartureBoard,
  emptySearchResponse,
  hafasError,
  locationResponse,
  makeDeparture,
  makeStop,
  messyDepartureBoard,
  quotaError,
} from '../services/rejseplanen/__fixtures__';
import type {
  Departure,
  DepartureBoardResponse,
  StopLocation,
} from '../services/rejseplanen/types';

const DEFAULT_PORT = 8100;

/** What the fake API should do. Switchable at runtime via `/__mock`. */
export type Scenario = 'default' | 'messy' | 'empty' | 'quota' | 'error' | 'slow';

export const SCENARIOS: Record<Scenario, string> = {
  default: 'Healthy API: a live timetable that counts down.',
  messy: 'Cancellations, early running, realtime platform changes.',
  empty: 'No stops found, no departures — the empty states.',
  quota: 'HTTP 200 with errorCode API_QUOTA (the real failure this avoids).',
  error: 'HTTP 500 on every endpoint.',
  slow: 'Healthy, but 3s latency — for checking spinners.',
};

function isScenario(v: string): v is Scenario {
  return v in SCENARIOS;
}

/* ------------------------------------------------------------------ *
 * Stop corpus
 *
 * A handful of Danish stops so name search and "near me" behave like the real
 * thing rather than always returning Sorgenfri. IDs and coordinates are
 * approximate — this is mock data, not a gazetteer.
 * ------------------------------------------------------------------ */

interface CorpusStop {
  extId: string;
  name: string;
  lat: number;
  lon: number;
  /** Lines calling at this stop, used to build its departure board. */
  lines: { name: string; direction: string; headway: number; category: string }[];
}

const CORPUS: CorpusStop[] = [
  {
    extId: '8600626',
    name: 'København H',
    lat: 55.6725,
    lon: 12.5648,
    lines: [
      { name: 'Re 2210', direction: 'Nykøbing F', headway: 30, category: 'Regionaltog' },
      { name: 'IC 934', direction: 'Aarhus H', headway: 60, category: 'InterCity' },
      { name: 'Bus 5C', direction: 'Herlev St.', headway: 6, category: 'Bus' },
      { name: 'A', direction: 'Hillerød St.', headway: 10, category: 'S-tog' },
    ],
  },
  {
    extId: '8600646',
    name: 'Nørreport St.',
    lat: 55.6832,
    lon: 12.5713,
    lines: [
      { name: 'A', direction: 'Hillerød St.', headway: 10, category: 'S-tog' },
      { name: 'E', direction: 'Holte St.', headway: 20, category: 'S-tog' },
      { name: 'M3', direction: 'Cityringen', headway: 4, category: 'Metro' },
      { name: 'Bus 6A', direction: 'Emdrup Torv', headway: 8, category: 'Bus' },
    ],
  },
  {
    extId: '8600858',
    name: 'Sorgenfri St.',
    lat: 55.7901,
    lon: 12.5005,
    lines: [
      { name: 'B', direction: 'København H', headway: 10, category: 'S-tog' },
      { name: 'Bus 190', direction: 'Holte St.', headway: 20, category: 'Bus' },
    ],
  },
  {
    extId: '8600703',
    name: 'Kongens Nytorv (Metro)',
    lat: 55.6797,
    lon: 12.5854,
    lines: [
      { name: 'M1', direction: 'Vestamager', headway: 4, category: 'Metro' },
      { name: 'M4', direction: 'Orientkaj', headway: 5, category: 'Metro' },
    ],
  },
  {
    extId: '8600856',
    name: 'Lyngby St.',
    lat: 55.7702,
    lon: 12.5033,
    lines: [
      { name: 'B', direction: 'København H', headway: 10, category: 'S-tog' },
      { name: 'Bus 300S', direction: 'Gladsaxe Trafikplads', headway: 15, category: 'Bus' },
    ],
  },
  {
    extId: '8600020',
    name: 'Odense St.',
    lat: 55.4022,
    lon: 10.3874,
    lines: [
      { name: 'IC 128', direction: 'København H', headway: 30, category: 'InterCity' },
      { name: 'Re 1732', direction: 'Svendborg St.', headway: 60, category: 'Regionaltog' },
    ],
  },
  {
    extId: '8600053',
    name: 'Aarhus H',
    lat: 56.1503,
    lon: 10.204,
    lines: [
      { name: 'IC 935', direction: 'København H', headway: 60, category: 'InterCity' },
      { name: 'L2', direction: 'Odder', headway: 30, category: 'Letbane' },
    ],
  },
  {
    extId: '8600079',
    name: 'Aalborg St.',
    lat: 57.0433,
    lon: 9.9178,
    lines: [{ name: 'IC 148', direction: 'København H', headway: 60, category: 'InterCity' }],
  },
  {
    extId: '8600798',
    name: 'Valby St.',
    lat: 55.6626,
    lon: 12.5148,
    lines: [
      { name: 'B', direction: 'Høje Taastrup St.', headway: 10, category: 'S-tog' },
      { name: 'C', direction: 'Frederikssund St.', headway: 10, category: 'S-tog' },
    ],
  },
  {
    extId: '8600683',
    name: 'Hellerup St.',
    lat: 55.7303,
    lon: 12.5637,
    lines: [
      { name: 'A', direction: 'Hundige St.', headway: 10, category: 'S-tog' },
      { name: 'F', direction: 'Ny Ellebjerg St.', headway: 6, category: 'S-tog' },
    ],
  },
];

function toStopLocation(stop: CorpusStop, extra: Partial<StopLocation> = {}): StopLocation {
  return makeStop({ extId: stop.extId, name: stop.name, lat: stop.lat, lon: stop.lon, ...extra });
}

/** Rough metre distance — good enough to sort a nearby list. */
function metresBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6_371_000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  return Math.round(R * Math.hypot(dLat, dLon));
}

/* ------------------------------------------------------------------ *
 * Live timetable
 * ------------------------------------------------------------------ */

/**
 * Build a departure board that behaves like a real one over time.
 *
 * Departures sit at absolute times anchored to `epoch` (server start), so they
 * genuinely count down between the app's 30s refetches and eventually drop off
 * the board — rather than resetting to "3 min" on every request, which is what
 * you get from regenerating relative to `now`.
 *
 * Delays and cancellations are derived from the departure's own index, so a
 * given service keeps its delay across refetches instead of flickering.
 */
function liveBoard(
  stop: CorpusStop,
  epoch: Date,
  now: Date,
  opts: { durationMinutes: number; maxJourneys: number },
): DepartureBoardResponse {
  const departures: Departure[] = [];
  const windowEnd = now.getTime() + opts.durationMinutes * 60_000;

  stop.lines.forEach((line, lineIndex) => {
    // Stagger lines so they don't all leave on the same minute.
    const offset = lineIndex * 2;
    for (let k = 0; ; k += 1) {
      const at = new Date(epoch.getTime() + (offset + k * line.headway) * 60_000);
      if (at.getTime() < now.getTime()) continue;
      if (at.getTime() > windowEnd) break;

      const seed = lineIndex * 13 + k * 7;
      const cancelled = seed % 29 === 0;
      const delay = cancelled ? undefined : [0, 0, 0, 1, 2, 4][seed % 6];

      departures.push(
        makeDeparture({
          now: at,
          inMinutes: 0,
          delayMinutes: delay === 0 ? undefined : delay,
          name: line.name,
          direction: line.direction,
          stop: stop.name,
          stopid: `A=1@O=${stop.name}@L=${stop.extId}@`,
          stopExtId: stop.extId,
          cancelled: cancelled || undefined,
          track: line.category === 'Bus' ? undefined : String((lineIndex % 4) + 1),
          Product: [{ name: line.name, catOutL: line.category, line: line.name }],
        }),
      );
    }
  });

  departures.sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  return { Departure: departures.slice(0, opts.maxJourneys) };
}

/* ------------------------------------------------------------------ *
 * Server
 * ------------------------------------------------------------------ */

const CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...CORS_HEADERS },
  });
}

export interface MockServerOptions {
  port?: number;
  scenario?: Scenario;
  /** Artificial latency in ms, so loading states are actually visible. */
  latencyMs?: number;
  /** Log every request. */
  quiet?: boolean;
}

export interface MockServer {
  port: number;
  /** `http://localhost:<port>/api` — for tools on this machine. */
  url: string;
  /**
   * `http://<lan-ip>:<port>/api`, falling back to localhost — the address
   * phones and emulators on the same network use. Informational only: the app
   * itself resolves the host at runtime (see `DEV_HOST_TOKEN` in
   * `services/rejseplanen/client.ts`), because no single host is reachable
   * from every client.
   */
  lanUrl: string;
  stop: () => void;
}

export function startMockServer(options: MockServerOptions = {}): MockServer {
  const port = options.port ?? Number(process.env.MOCK_API_PORT ?? DEFAULT_PORT);
  const baseLatency = options.latencyMs ?? Number(process.env.MOCK_LATENCY_MS ?? 150);
  const quiet = options.quiet ?? false;

  let scenario: Scenario = options.scenario ?? 'default';
  // Anchors the timetable; departures count down from here.
  const epoch = new Date();

  const log = (msg: string) => {
    if (!quiet) console.log(`[mock-api] ${msg}`);
  };

  const server = Bun.serve({
    port,
    idleTimeout: 30,
    async fetch(req) {
      const url = new URL(req.url);
      const path = url.pathname;

      if (req.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }

      // --- control plane -------------------------------------------------
      if (path === '/__mock' || path === '/__mock/') {
        const requested = url.searchParams.get('scenario');
        if (requested && isScenario(requested)) {
          scenario = requested;
          log(`scenario → ${scenario}`);
        }
        return controlPage(scenario, port);
      }

      if (path === '/__mock/scenario') {
        const requested = url.searchParams.get('name') ?? '';
        if (!isScenario(requested)) {
          return json(
            { error: `Unknown scenario. Try: ${Object.keys(SCENARIOS).join(', ')}` },
            400,
          );
        }
        scenario = requested;
        log(`scenario → ${scenario}`);
        return json({ scenario });
      }

      // --- API -----------------------------------------------------------
      const endpoint = path.replace(/^\/api\//, '');
      log(`${endpoint || path}${url.search ? ` ${url.search.slice(0, 120)}` : ''}  [${scenario}]`);

      const latency = scenario === 'slow' ? 3_000 : baseLatency;
      if (latency > 0) await Bun.sleep(latency);

      if (scenario === 'error') {
        return json(hafasError('SVC_FAILED', 'Mock server: simulated failure'), 500);
      }
      if (scenario === 'quota') {
        // HTTP 200 on purpose — that's how HAFAS reports it.
        return json(quotaError);
      }

      switch (endpoint) {
        case 'location.name':
          return json(handleSearch(url, scenario));
        case 'location.nearbystops':
          return json(handleNearby(url, scenario));
        case 'departureBoard':
          return json(handleDepartureBoard(url, scenario, epoch));
        default:
          return json(
            {
              errorCode: 'SVC_NOT_IMPLEMENTED',
              errorText: `The mock server does not implement "${endpoint}". Add it in scripts/mock-api-server.ts.`,
            },
            404,
          );
      }
    },
  });

  const lanIp = lanAddress();
  log(`listening on http://localhost:${port}/api`);
  if (lanIp) log(`reachable from devices at http://${lanIp}:${port}/api`);
  log(`scenario "${scenario}" — switch at http://localhost:${port}/__mock`);

  return {
    port,
    url: `http://localhost:${port}/api`,
    lanUrl: `http://${lanIp ?? 'localhost'}:${port}/api`,
    stop: () => void server.stop(true),
  };
}

function handleSearch(url: URL, scenario: Scenario) {
  if (scenario === 'empty') return emptySearchResponse;

  const input = (url.searchParams.get('input') ?? '').trim().toLowerCase();
  if (!input) return emptySearchResponse;

  const matches = CORPUS.filter((s) => s.name.toLowerCase().includes(input));
  return locationResponse(
    matches.map((s, i) =>
      // Real weights decrease with match quality; mimic that so ordering is testable.
      toStopLocation(s, { weight: 20_000 - i * 500 }),
    ),
  );
}

function handleNearby(url: URL, scenario: Scenario) {
  if (scenario === 'empty') return emptySearchResponse;

  const lat = Number(url.searchParams.get('originCoordLat'));
  const lon = Number(url.searchParams.get('originCoordLong'));
  const maxNo = Number(url.searchParams.get('maxNo') ?? 15);
  const origin =
    Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : { lat: 55.6761, lon: 12.5683 };

  const nearest = CORPUS.map((s) => toStopLocation(s, { dist: metresBetween(origin, s) }))
    // Nearest first, so `maxNo` caps by proximity the way the real service does.
    .sort((a, b) => (a.dist ?? 0) - (b.dist ?? 0))
    .slice(0, maxNo);

  // Hand the capped set back in name order: the app promises nearest-first, so
  // don't do its sorting for it and hide a regression.
  nearest.sort((a, b) => a.name.localeCompare(b.name));

  return locationResponse(nearest);
}

function handleDepartureBoard(url: URL, scenario: Scenario, epoch: Date) {
  if (scenario === 'empty') return emptyDepartureBoard;

  const now = new Date();
  if (scenario === 'messy') return messyDepartureBoard(now);

  const extId = url.searchParams.get('id') ?? '';
  const stop =
    CORPUS.find((s) => extId.includes(s.extId)) ??
    // Unknown stop: still serve something, so a stale favourite isn't a dead end.
    CORPUS[0];

  return liveBoard(stop, epoch, now, {
    durationMinutes: Number(url.searchParams.get('duration') ?? 120),
    maxJourneys: Number(url.searchParams.get('maxJourneys') ?? 30),
  });
}

/** First non-internal IPv4 address, so phones/emulators can reach the server. */
export function lanAddress(): string | undefined {
  for (const addresses of Object.values(networkInterfaces())) {
    for (const addr of addresses ?? []) {
      if (addr.family === 'IPv4' && !addr.internal) return addr.address;
    }
  }
  return undefined;
}

function controlPage(current: Scenario, port: number): Response {
  const rows = Object.entries(SCENARIOS)
    .map(([name, description]) => {
      const active = name === current;
      return `<li${active ? ' class="active"' : ''}>
        <a href="/__mock?scenario=${name}"><code>${name}</code></a>
        <span>${description}</span>
        ${active ? '<em>active</em>' : ''}
      </li>`;
    })
    .join('\n');

  return new Response(
    `<!doctype html><meta charset="utf-8"><title>Mock Rejseplanen API</title>
    <style>
      body{font:15px/1.5 system-ui,sans-serif;max-width:44rem;margin:3rem auto;padding:0 1rem}
      h1{font-size:1.3rem} code{background:#8882;padding:.1em .35em;border-radius:3px}
      ul{list-style:none;padding:0} li{padding:.6rem .8rem;border-radius:6px;display:flex;gap:.6rem;align-items:baseline;flex-wrap:wrap}
      li.active{background:#2e7d3222;outline:1px solid #2e7d3255}
      li span{opacity:.75} em{color:#2e7d32;font-style:normal;font-weight:600}
      a{text-decoration:none} a:hover code{background:#8884}
      p.hint{opacity:.7;font-size:.9em}
      @media(prefers-color-scheme:dark){body{background:#111;color:#eee}}
    </style>
    <h1>Mock Rejseplanen API</h1>
    <p>Serving <code>http://localhost:${port}/api</code>. Pick a scenario, then pull-to-refresh in the app.</p>
    <ul>${rows}</ul>
    <p class="hint">Also switchable from a script: <code>curl "localhost:${port}/__mock/scenario?name=quota"</code></p>`,
    { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', ...CORS_HEADERS } },
  );
}

if (import.meta.main) {
  const requested = process.env.MOCK_SCENARIO ?? 'default';
  if (!isScenario(requested)) {
    console.error(
      `Unknown MOCK_SCENARIO "${requested}". Valid: ${Object.keys(SCENARIOS).join(', ')}`,
    );
    process.exit(1);
  }
  startMockServer({ scenario: requested });
}
