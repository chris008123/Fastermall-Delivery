import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

import { API_BASE_URL } from '@/src/config/env';
import { reportError } from '@/src/services/monitoring';
import { extractFieldErrors, type FieldErrors } from '@/src/utils/fieldErrors';

export { API_BASE_URL };

// The access token lives in the platform keychain/keystore (encrypted), not
// plain AsyncStorage. SecureStore keys can't contain "@", hence a new name;
// the old AsyncStorage key is only read to carry an existing session across.
const TOKEN_KEY = 'fastermall_delivery_access_token';
const LEGACY_TOKEN_KEY = '@fastermall_delivery_access_token';
// Swapped for a new access token when the old one runs out (about 12 hours),
// so a rider is not signed out mid-shift. It works once: each refresh returns
// a new one. Missing for a session started by an older app version.
const REFRESH_KEY = 'fastermall_delivery_refresh_token';

/** Requests give up after this long. Generous because the backend can take a
 * while to wake up after sitting idle. */
const DEFAULT_TIMEOUT_MS = 30_000;

export async function getAccessToken() {
  const token = await SecureStore.getItemAsync(TOKEN_KEY);
  if (token) return token;

  const legacy = await AsyncStorage.getItem(LEGACY_TOKEN_KEY);
  if (legacy) {
    await SecureStore.setItemAsync(TOKEN_KEY, legacy);
    await AsyncStorage.removeItem(LEGACY_TOKEN_KEY);
    return legacy;
  }

  return null;
}

export async function saveAccessToken(token: string) {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
  await AsyncStorage.removeItem(LEGACY_TOKEN_KEY);
}

export async function getRefreshToken() {
  return SecureStore.getItemAsync(REFRESH_KEY);
}

/** What sign-in and refresh return: the access token and, from servers that
 * send one, the refresh token that replaces any earlier one. */
export async function saveSession(accessToken: string, refreshToken?: string | null) {
  await saveAccessToken(accessToken);
  if (refreshToken) await SecureStore.setItemAsync(REFRESH_KEY, refreshToken);
  else await SecureStore.deleteItemAsync(REFRESH_KEY);
}

/** Forgets the whole session: the access token and the refresh token. */
export async function clearAccessToken() {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
  await SecureStore.deleteItemAsync(REFRESH_KEY);
  await AsyncStorage.removeItem(LEGACY_TOKEN_KEY);
}

let onSessionExpired: (() => void) | null = null;

/** The auth store registers here, so a 401 on any signed-in request ends the
 * session without api.ts having to import the store. */
export function setSessionExpiredHandler(handler: (() => void) | null) {
  onSessionExpired = handler;
}

/** An error response from the backend, with its HTTP status so callers can
 * tell "your session ended" (401/403) from "the server is struggling". */
export class ApiError extends Error {
  readonly status: number;
  /** Problems the server tied to a specific input, by field name. Often empty. */
  readonly fieldErrors: FieldErrors;
  /** The server's own error code, e.g. 'ORDER_NOT_PAID' or 'FILE_INFECTED'. */
  readonly code?: string;

  constructor(message: string, status: number, fieldErrors: FieldErrors = {}, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.code = code;
  }
}

/** The server's error code, when `e` is an API error that carried one. */
export function errorCode(e: unknown): string | undefined {
  return e instanceof ApiError ? e.code : undefined;
}

function extractCode(data: unknown): string | undefined {
  const code = data && typeof data === 'object' ? (data as { code?: unknown }).code : undefined;
  return typeof code === 'string' ? code : undefined;
}

type ApiOptions = RequestInit & {
  auth?: boolean;
  /** Overrides the default 30 second timeout. */
  timeoutMs?: number;
};

/**
 * Pulls a human-readable message out of a backend error body.
 * Handles: { message: string }, { message: string[] }, { error: string },
 * { error: { message: string | string[] } }, and plain-text bodies.
 */
function extractErrorMessage(data: unknown, status: number): string {
  const fallback = `Request failed with status ${status}`;

  if (typeof data === 'string' && data.trim()) {
    return data;
  }

  if (typeof data !== 'object' || data === null) {
    return fallback;
  }

  const body = data as { message?: unknown; error?: unknown };
  const raw = body.message ?? body.error;

  if (typeof raw === 'string') {
    return raw;
  }

  if (Array.isArray(raw)) {
    return raw.join(', ');
  }

  if (raw && typeof raw === 'object') {
    const inner = (raw as { message?: unknown }).message;
    if (typeof inner === 'string') return inner;
    if (Array.isArray(inner)) return inner.join(', ');
  }

  return fallback;
}

type Answer = { response: Response; data: unknown };

/** One request and its parsed answer. Throws an ApiError with status 0 when
 * no answer came (no connection, or the timeout). */
async function send(path: string, options: ApiOptions, token: string | null): Promise<Answer> {
  const { auth: _auth, headers, timeoutMs = DEFAULT_TIMEOUT_MS, ...requestOptions } = options;

  const requestHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string> | undefined),
  };

  if (token) {
    requestHeaders.Authorization = `Bearer ${token}`;
  }

  // One AbortController covers both the timeout and a caller-supplied signal.
  const controller = new AbortController();
  const callerSignal = requestOptions.signal;
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort();
    else callerSignal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let response: Response;
  let text: string;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...requestOptions,
      headers: requestHeaders,
      signal: controller.signal,
    });
    text = await response.text();
  } catch (error) {
    // A caller that cancelled on purpose gets its own abort back.
    if (callerSignal?.aborted && !timedOut) throw error;

    // Status 0 = never got an answer. Callers treat it as "try again", never
    // as "your session ended".
    throw new ApiError(
      timedOut
        ? 'The server took too long to respond. Check your connection and try again.'
        : "Can't reach Fastermall. Check your connection and try again.",
      0,
    );
  } finally {
    clearTimeout(timer);
  }

  let data: unknown = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  return { response, data };
}

type Refreshed = 'ok' | 'ended';

let refreshInFlight: Promise<Refreshed> | null = null;

/**
 * Swaps the refresh token for a new pair (POST /staff/refresh). `usedToken`
 * is the access token the failed request was sent with.
 *
 *  - 'ok': there is a new access token; send the request again.
 *  - 'ended': the server no longer accepts this session (or there is no
 *    refresh token), so the rider has to sign in again.
 *  - throws a status-0 ApiError when the server could not be reached or had a
 *    bad moment: that is "try again", never "signed out".
 *
 * A refresh token works once, so requests that fail together share one call.
 */
function refreshSession(usedToken: string | null): Promise<Refreshed> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async (): Promise<Refreshed> => {
    // Another request already refreshed while this one was on its way.
    const current = await getAccessToken();
    if (current && current !== usedToken) return 'ok';

    const refreshToken = await getRefreshToken();
    if (!refreshToken) return 'ended';

    const { response, data } = await send(
      '/staff/refresh',
      { method: 'POST', body: JSON.stringify({ refreshToken }) },
      null,
    );

    if (response.ok) {
      const body = (data && typeof data === 'object' && 'data' in data ? (data as { data: unknown }).data : data) as
        | { accessToken?: unknown; refreshToken?: unknown }
        | null;
      if (typeof body?.accessToken !== 'string' || !body.accessToken) {
        throw new ApiError("Can't reach Fastermall. Check your connection and try again.", 0);
      }
      await saveSession(body.accessToken, typeof body.refreshToken === 'string' ? body.refreshToken : null);
      return 'ok';
    }

    // 400/401/403: the refresh token is wrong, used, expired or the account is disabled.
    if (response.status === 400 || response.status === 401 || response.status === 403) return 'ended';

    // 429 or a server error: the session may well still be good.
    throw new ApiError('Fastermall is having trouble right now. Try again in a moment.', 0);
  })().finally(() => {
    refreshInFlight = null;
  });

  return refreshInFlight;
}

export async function apiFetch<T>(
  path: string,
  options: ApiOptions = {},
): Promise<T> {
  const { auth = true } = options;

  const token = auth ? await getAccessToken() : null;
  let { response, data } = await send(path, options, token);

  // A rejected token on a signed-in request: the access token has usually
  // just run out. Get a new one and send the request once more; only when
  // that isn't possible is the session over.
  // (A wrong password on the sign-in request is also a 401, but that one
  // is sent with auth: false.)
  if (response.status === 401 && auth) {
    const refreshed = await refreshSession(token);
    if (refreshed === 'ok') {
      ({ response, data } = await send(path, options, await getAccessToken()));
    }
    if (response.status === 401) {
      onSessionExpired?.();
    }
  }

  if (!response.ok) {
    const apiError = new ApiError(extractErrorMessage(data, response.status), response.status, extractFieldErrors(data), extractCode(data));

    // The server failing is worth hearing about. Wrong passwords, expired
    // sessions and other 4xx answers are normal, so they are not reported.
    if (response.status >= 500) {
      reportError(apiError, { status: response.status, path: path.split('?')[0].replace(/[0-9a-f-]{8,}/gi, ':id') });
    }

    throw apiError;
  }

  return data as T;
}
