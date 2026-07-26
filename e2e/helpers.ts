import { expect, type Page } from '@playwright/test';

import { departureResponse, FROZEN_NOW, nearbyResponse, searchResponse } from './fixtures';

/**
 * Shared E2E helpers: network mocking for the Rejseplanen API, a pinned clock,
 * store seeding (via the zustand-persist localStorage key), and small navigation
 * utilities.
 */

/**
 * A JSON-serialisable response body. Intentionally `object` rather than
 * `Record<string, unknown>` so the typed fixtures — which are interfaces without
 * index signatures — can be passed straight through.
 */
type Json = object;

/** Either a JSON body (200) or an explicit HTTP status with optional body. */
export type ApiReply = Json | { httpStatus: number; body?: Json };

export interface ApiMocks {
  /** `location.name` reply. Defaults to the "sorgenfri" fixture. */
  search?: ApiReply;
  /** `location.nearbystops` reply. Defaults to the nearby fixture. */
  nearby?: ApiReply;
  /** `departureBoard` reply. Defaults to the departures fixture. */
  departureBoard?: ApiReply;
}

function isStatusReply(r: ApiReply): r is { httpStatus: number; body?: Json } {
  return typeof r === 'object' && r !== null && 'httpStatus' in r;
}

/** Everything the app is allowed to load for real: its own static bundle. */
const LOCAL_ORIGIN = /^http:\/\/localhost(:\d+)?\//;

/**
 * Intercept the network and serve the Rejseplanen API locally.
 *
 * Deliberately **fails closed**: a single catch-all route matches every request,
 * serves the mocked endpoints, lets the local bundle through, and aborts
 * anything else. Matching only `rejseplanen.dk/api/` (as this used to) is an
 * allowlist by hostname — change `REJSEPLANEN_BASE_URL`, or add an endpoint on
 * another host, and the mock silently misses while the browser quietly spends
 * real quota. Anything unrecognised now fails the test instead.
 *
 * The `access-control-allow-origin` header is required because the browser still
 * enforces CORS on the (cross-origin) mocked response.
 */
export async function mockApi(page: Page, mocks: ApiMocks = {}): Promise<void> {
  const replies: Record<string, ApiReply> = {
    'location.name': mocks.search ?? searchResponse,
    'location.nearbystops': mocks.nearby ?? nearbyResponse,
    departureBoard: mocks.departureBoard ?? departureResponse,
  };

  await page.route('**/*', async (route) => {
    const url = route.request().url();

    if (LOCAL_ORIGIN.test(url)) {
      await route.continue();
      return;
    }

    const endpoint = Object.keys(replies).find((e) => url.includes(`/${e}?`));
    if (!endpoint) {
      // Loud failure: the request never leaves the machine, and the test fails
      // on the resulting app error rather than passing against live data.
      console.error(`[mockApi] blocked unmocked external request: ${url}`);
      await route.abort('blockedbyclient');
      return;
    }

    const reply = replies[endpoint];
    const status = isStatusReply(reply) ? reply.httpStatus : 200;
    const body = isStatusReply(reply) ? (reply.body ?? {}) : reply;

    await route.fulfill({
      status,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(body),
    });
  });
}

/**
 * Pin the page's `Date.now()` / `new Date()` to the same frozen instant the
 * departure fixtures are built around, so "minutes until" is deterministic.
 *
 * `setFixedTime` rather than `clock.install`: it fakes only the clock and leaves
 * timers running, which matters because the app relies on real `setInterval` and
 * `requestAnimationFrame` (React Query polling, Reanimated, expo-router).
 * Must be called before navigation to cover the first render.
 */
export async function freezeClock(page: Page, at: Date = FROZEN_NOW): Promise<void> {
  await page.clock.setFixedTime(at);
}

export interface SeededStop {
  id: string;
  extId: string;
  name: string;
}

/**
 * Pre-populate the persisted zustand store (favorites / selected stop) by
 * writing the localStorage key BEFORE the app boots. Must be called before
 * `gotoApp`.
 */
export async function seedStore(
  page: Page,
  state: { favorites?: SeededStop[]; selectedExtId?: string | null },
): Promise<void> {
  const payload = {
    favorites: state.favorites ?? [],
    selectedExtId: state.selectedExtId ?? null,
  };
  await page.addInitScript((s) => {
    window.localStorage.setItem('next-train-stops', JSON.stringify({ state: s, version: 0 }));
  }, payload);
}

/**
 * Navigate to a route and wait until the tab bar is interactive.
 * Freezes the clock first so the first paint already sees the fixed time.
 */
export async function gotoApp(page: Page, path = '/'): Promise<void> {
  await freezeClock(page);
  await page.goto(path);
  await expect(page.getByTestId('tab-search')).toBeVisible();
}

/** Click a bottom-tab button by its screen. */
export async function openTab(
  page: Page,
  tab: 'departures' | 'search' | 'favorites',
): Promise<void> {
  await page.getByTestId(`tab-${tab}`).click();
}
