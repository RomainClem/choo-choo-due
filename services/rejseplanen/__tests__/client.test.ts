import { afterEach, describe, expect, it, mock, spyOn } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { authError, paramError, quotaError } from '../__fixtures__';
import { DEV_HOST_TOKEN, RejseplanenError, request, substituteDevHost } from '../client';

// The access ID / base URL come from the expo-constants mock in test/setup.ts
// (client.ts snapshots them at import time).
const BASE_URL = 'https://api.test.local/api';

type Body = { ok?: boolean; errorCode?: string; errorText?: string };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockFetch(response: Response) {
  return spyOn(globalThis, 'fetch').mockResolvedValue(response);
}

function requestedUrl(fetchSpy: ReturnType<typeof mockFetch>): string {
  return String(fetchSpy.mock.calls[0][0]);
}

describe('request', () => {
  afterEach(() => {
    mock.restore();
  });

  it('calls the endpoint with accessId, format=json and the given params', async () => {
    const fetchSpy = mockFetch(jsonResponse({ ok: true }));
    const body = await request<Body>('departureBoard', { id: '8600626', duration: 120 });
    expect(body.ok).toBe(true);

    const url = requestedUrl(fetchSpy);
    expect(url.startsWith(`${BASE_URL}/departureBoard?`)).toBe(true);
    expect(url).toContain('accessId=test-access-id');
    expect(url).toContain('format=json');
    expect(url).toContain('id=8600626');
    expect(url).toContain('duration=120');
  });

  it('omits undefined and empty-string params', async () => {
    const fetchSpy = mockFetch(jsonResponse({}));
    await request('location.name', { input: 'valby', empty: '', missing: undefined });

    const url = requestedUrl(fetchSpy);
    expect(url).toContain('input=valby');
    expect(url).not.toContain('empty=');
    expect(url).not.toContain('missing=');
  });

  it('URL-encodes param values', async () => {
    const fetchSpy = mockFetch(jsonResponse({}));
    await request('location.name', { input: 'københavn h & co' });

    expect(requestedUrl(fetchSpy)).toContain(`input=${encodeURIComponent('københavn h & co')}`);
  });

  it('throws a RejseplanenError on a non-OK HTTP status', async () => {
    mockFetch(jsonResponse({}, 500));
    const err = await request('departureBoard', {}).catch((e) => e);
    expect(err).toBeInstanceOf(RejseplanenError);
    expect((err as RejseplanenError).message).toBe('HTTP 500 calling departureBoard');
  });

  it('surfaces a rate-limit response as an error rather than empty data', async () => {
    // Exactly the failure this mocking setup exists to avoid in the first place.
    mockFetch(jsonResponse({}, 429));
    const err = await request('departureBoard', {}).catch((e) => e);
    expect(err).toBeInstanceOf(RejseplanenError);
    expect((err as RejseplanenError).message).toBe('HTTP 429 calling departureBoard');
  });

  describe('HAFAS errors arriving with HTTP 200', () => {
    // HAFAS reports functional failures in the body, not the status line — a
    // client that only checks res.ok silently treats these as valid data.
    it.each([
      ['auth', authError],
      ['quota', quotaError],
      ['param', paramError],
    ])('turns a %s error into a RejseplanenError carrying the code', async (_label, fixture) => {
      mockFetch(jsonResponse(fixture));
      const err = await request('departureBoard', {}).catch((e) => e);
      expect(err).toBeInstanceOf(RejseplanenError);
      expect((err as RejseplanenError).code).toBe(fixture.errorCode);
      expect((err as RejseplanenError).message).toBe(fixture.errorText);
    });
  });

  it('falls back to a generic message when errorText is missing', async () => {
    mockFetch(jsonResponse({ errorCode: 'SVC_PARAM' }));
    const err = await request('departureBoard', {}).catch((e) => e);
    expect((err as RejseplanenError).message).toBe('API error SVC_PARAM');
  });

  // The empty-ACCESS_ID throw path is not testable here: the key is snapshotted
  // at module load from the test/setup.ts mock, which always provides one.
});

describe('substituteDevHost', () => {
  const MOCK_URL = `http://${DEV_HOST_TOKEN}:8100/api`;

  it('swaps the token for the host the bundle was loaded from', () => {
    expect(substituteDevHost(MOCK_URL, 'localhost')).toBe('http://localhost:8100/api');
    expect(substituteDevHost(MOCK_URL, '192.168.0.98')).toBe('http://192.168.0.98:8100/api');
  });

  it('falls back to localhost when no host could be detected', () => {
    expect(substituteDevHost(MOCK_URL, undefined)).toBe('http://localhost:8100/api');
    expect(substituteDevHost(MOCK_URL, '')).toBe('http://localhost:8100/api');
  });

  it('leaves token-free URLs untouched, so live mode never rewrites anything', () => {
    expect(substituteDevHost('https://www.rejseplanen.dk/api', 'evil-host')).toBe(
      'https://www.rejseplanen.dk/api',
    );
  });

  // dev-mock.ts and app.config.ts cannot import client.ts (it drags in
  // expo-constants, which only loads under Metro), so each duplicates the
  // token literal. This is the guard against the copies drifting.
  it.each(['scripts/dev-mock.ts', 'app.config.ts'])(
    'agrees with the token duplicated in %s',
    (file) => {
      const source = readFileSync(join(import.meta.dir, '..', '..', '..', file), 'utf8');
      expect(source).toContain(`const DEV_HOST_TOKEN = '${DEV_HOST_TOKEN}'`);
    },
  );
});

describe('network guard', () => {
  // The quota protection itself. If this ever stops throwing, a forgotten stub
  // becomes a real API request instead of a failing test.
  it('refuses an unstubbed fetch instead of reaching the network', async () => {
    const err = await request('departureBoard', { id: '8600858' }).catch((e: Error) => e);
    expect(err).not.toBeInstanceOf(RejseplanenError);
    expect((err as Error).message).toContain('Unmocked fetch in a unit test');
  });
});
