import Constants from 'expo-constants';

/**
 * Thin fetch wrapper for the Rejseplanen Labs API 2.0.
 *
 * Injects the `accessId` and `format=json`, and turns HAFAS `errorCode`
 * responses (which arrive with HTTP 200) into thrown errors.
 */

const extra = Constants.expoConfig?.extra ?? {};

/**
 * Credentials and host, with `EXPO_PUBLIC_*` taking precedence over
 * `expoConfig.extra`.
 *
 * The two sources are not redundant. `EXPO_PUBLIC_*` values are inlined by
 * Expo's Babel transform, so changing one invalidates Metro's cache for this
 * module. `expoConfig.extra` is *not* part of that cache key — so switching
 * between `bun run start` and `bun run start:mock` can otherwise be served a
 * stale bundle still pointing at the previous API. That failure is silent and
 * spends real quota, so the cache-busting variables win.
 */
const ACCESS_ID: string =
  process.env.EXPO_PUBLIC_REJSEPLANEN_ACCESS_ID ?? extra.rejseplanenAccessId ?? '';
const BASE_URL: string =
  process.env.EXPO_PUBLIC_REJSEPLANEN_BASE_URL ??
  extra.rejseplanenBaseUrl ??
  'https://www.rejseplanen.dk/api';

export class RejseplanenError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'RejseplanenError';
  }
}

/**
 * Call a Rejseplanen endpoint (e.g. "departureBoard") with query params.
 * Returns the parsed JSON body typed as `T`.
 */
export async function request<T extends { errorCode?: string; errorText?: string }>(
  endpoint: string,
  params: Record<string, string | number | undefined>,
): Promise<T> {
  if (!ACCESS_ID) {
    throw new RejseplanenError(
      'Missing REJSEPLANEN_ACCESS_ID. Copy .env.example to .env and set your key.',
    );
  }

  // Build the query string by hand: React Native's Hermes runtime ships a
  // `URL` polyfill that does NOT implement `searchParams`, so using it here
  // would silently drop every parameter (accessId, input, …) and the request
  // would come back empty.
  const query: Record<string, string | number> = {
    accessId: ACCESS_ID,
    format: 'json',
  };
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') query[k] = v;
  }
  const qs = Object.entries(query)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');

  const res = await fetch(`${BASE_URL}/${endpoint}?${qs}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new RejseplanenError(`HTTP ${res.status} calling ${endpoint}`);
  }

  const body = (await res.json()) as T;
  if (body.errorCode) {
    throw new RejseplanenError(body.errorText ?? `API error ${body.errorCode}`, body.errorCode);
  }
  return body;
}
