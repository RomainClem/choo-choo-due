/**
 * Error-shaped responses.
 *
 * HAFAS reports functional errors with **HTTP 200** and an `errorCode` in the
 * body, so these are ordinary JSON fixtures rather than transport failures.
 * Mocking is the only practical way to exercise them — you cannot ask the live
 * API to be over quota on demand.
 */

interface HafasError {
  errorCode: string;
  errorText: string;
}

export function hafasError(errorCode: string, errorText: string): HafasError {
  return { errorCode, errorText };
}

/** Bad or missing `accessId`. */
export const authError = hafasError('API_AUTH', 'Invalid or missing accessId');

/** Monthly request quota exhausted — the failure this whole setup exists to avoid. */
export const quotaError = hafasError('API_QUOTA', 'Quota exceeded for this access ID');

/** Malformed request parameters. */
export const paramError = hafasError('SVC_PARAM', 'Invalid parameter value');

/** Unknown stop ID. */
export const locationError = hafasError('SVC_LOC', 'Location missing or invalid');
