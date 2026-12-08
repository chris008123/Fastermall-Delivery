// The access token lasts about 12 hours. When it runs out the server answers
// 401; the app then swaps its refresh token for a new pair and sends the
// request again, so a rider is not signed out in the middle of a shift.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

import {
  apiFetch,
  clearAccessToken,
  getAccessToken,
  getRefreshToken,
  saveSession,
  setSessionExpiredHandler,
} from '@/src/services/api';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (k: string) => store.get(k) ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => void store.set(k, v)),
    deleteItemAsync: jest.fn(async (k: string) => void store.delete(k)),
    __store: store,
  };
});

const secureStore = (SecureStore as unknown as { __store: Map<string, string> }).__store;
const mockFetch = jest.fn();
const json = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) }) as Response;
const pair = { success: true, data: { accessToken: 'new-access', refreshToken: 'new-refresh-token-0123456789' } };
const urls = () => mockFetch.mock.calls.map((c) => String(c[0]).replace(/^.*\/api\/v1/, ''));
const bearer = (i: number) => mockFetch.mock.calls[i][1].headers.Authorization;
const expired = jest.fn();

beforeEach(async () => {
  jest.clearAllMocks();
  secureStore.clear();
  await AsyncStorage.clear();
  globalThis.fetch = mockFetch as unknown as typeof fetch;
  setSessionExpiredHandler(expired);
  await saveSession('old-access', 'old-refresh-token-0123456789');
});

describe('an expired access token', () => {
  it('is swapped for a new one and the request is sent again', async () => {
    mockFetch
      .mockResolvedValueOnce(json(401, { message: 'Unauthorized' }))
      .mockResolvedValueOnce(json(201, pair))
      .mockResolvedValueOnce(json(200, { success: true, data: [1] }));

    await expect(apiFetch('/logistics/me/deliveries')).resolves.toEqual({ success: true, data: [1] });

    expect(urls()).toEqual(['/logistics/me/deliveries', '/staff/refresh', '/logistics/me/deliveries']);
    expect(JSON.parse(mockFetch.mock.calls[1][1].body)).toEqual({ refreshToken: 'old-refresh-token-0123456789' });
    expect(mockFetch.mock.calls[1][1].headers.Authorization).toBeUndefined();
    expect(bearer(2)).toBe('Bearer new-access');
    expect(await getAccessToken()).toBe('new-access');
    expect(await getRefreshToken()).toBe('new-refresh-token-0123456789');
    expect(expired).not.toHaveBeenCalled();
  });

  it('several requests failing together share one refresh (the token works only once)', async () => {
    mockFetch.mockImplementation(async (url: string, init: { headers: Record<string, string> }) => {
      if (String(url).endsWith('/staff/refresh')) return json(201, pair);
      return init.headers.Authorization === 'Bearer new-access' ? json(200, { ok: true }) : json(401, {});
    });

    await Promise.all([apiFetch('/a'), apiFetch('/b'), apiFetch('/c')]);

    expect(urls().filter((u) => u === '/staff/refresh')).toHaveLength(1);
    expect(expired).not.toHaveBeenCalled();
  });

  it('ends the session when the server refuses the refresh token', async () => {
    mockFetch
      .mockResolvedValueOnce(json(401, { message: 'Unauthorized' }))
      .mockResolvedValueOnce(json(401, { message: 'Session ended', code: 'SESSION_INVALID' }));

    await expect(apiFetch('/x')).rejects.toMatchObject({ status: 401 });

    expect(expired).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('ends the session when there is no refresh token (signed in with an older app)', async () => {
    await clearAccessToken();
    await saveSession('old-access');
    mockFetch.mockResolvedValueOnce(json(401, {}));

    await expect(apiFetch('/x')).rejects.toMatchObject({ status: 401 });

    expect(urls()).toEqual(['/x']);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('does not sign the rider out when the refresh cannot reach the server', async () => {
    mockFetch.mockResolvedValueOnce(json(401, {})).mockRejectedValueOnce(new TypeError('Network request failed'));

    await expect(apiFetch('/x')).rejects.toMatchObject({ status: 0 });

    expect(expired).not.toHaveBeenCalled();
    expect(await getRefreshToken()).toBe('old-refresh-token-0123456789');
  });

  it('does not sign the rider out when the server has a bad moment during the refresh', async () => {
    mockFetch.mockResolvedValueOnce(json(401, {})).mockResolvedValueOnce(json(502, 'Bad gateway'));

    await expect(apiFetch('/x')).rejects.toMatchObject({ status: 0 });
    expect(expired).not.toHaveBeenCalled();
  });

  it('gives up after one retry, so a refused new token cannot loop', async () => {
    mockFetch
      .mockResolvedValueOnce(json(401, {}))
      .mockResolvedValueOnce(json(201, pair))
      .mockResolvedValueOnce(json(401, {}));

    await expect(apiFetch('/x')).rejects.toMatchObject({ status: 401 });

    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('never refreshes for a request sent without sign-in (a wrong password is a 401 too)', async () => {
    mockFetch.mockResolvedValueOnce(json(401, { message: 'Invalid credentials' }));

    await expect(apiFetch('/staff/login', { method: 'POST', auth: false })).rejects.toMatchObject({ status: 401 });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(expired).not.toHaveBeenCalled();
  });
});

describe('clearing the session', () => {
  it('removes the refresh token too', async () => {
    await clearAccessToken();
    expect(await getAccessToken()).toBeNull();
    expect(await getRefreshToken()).toBeNull();
  });
});
