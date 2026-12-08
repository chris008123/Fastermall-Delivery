import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

import { ApiError, apiFetch, clearAccessToken, getAccessToken, saveSession } from '@/src/services/api';
import { useAuthStore } from '@/src/stores/authStore';
import { useJobsStore } from '@/src/stores/jobsStore';
import { usePayoutStore } from '@/src/stores/payoutStore';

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

jest.mock('@/src/services/api', () => ({
  ...jest.requireActual('@/src/services/api'),
  apiFetch: jest.fn(),
  getAccessToken: jest.fn(),
  saveAccessToken: jest.fn(),
  saveSession: jest.fn(),
  clearAccessToken: jest.fn(),
}));

const mockApiFetch = apiFetch as jest.Mock;
const mockGetToken = getAccessToken as jest.Mock;
const mockClearToken = clearAccessToken as jest.Mock;
const mockSaveSession = saveSession as jest.Mock;

const partner = { id: 'u1', email: 'a@b.co', fullName: 'Ama', role: 'DELIVERY_PARTNER' };

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  useAuthStore.setState({ isAuthenticated: false, isHydrating: true, user: null, sessionExpired: false });
  mockGetToken.mockResolvedValue('token');
});

describe('hydrate (opening the app)', () => {
  it('keeps the partner signed in when there is no connection', async () => {
    mockApiFetch.mockRejectedValue(new TypeError('Network request failed'));
    await useAuthStore.getState().hydrate();
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(mockClearToken).not.toHaveBeenCalled();
  });

  it('keeps the partner signed in when the server has a bad moment', async () => {
    mockApiFetch.mockRejectedValue(new ApiError('Bad gateway', 502));
    await useAuthStore.getState().hydrate();
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(mockClearToken).not.toHaveBeenCalled();
  });

  it('signs out when the server says the session is over', async () => {
    mockApiFetch.mockRejectedValue(new ApiError('Unauthorized', 401));
    await useAuthStore.getState().hydrate();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(mockClearToken).toHaveBeenCalled();
  });

  it('signs out an account that is not a delivery partner', async () => {
    mockApiFetch.mockResolvedValue({ success: true, data: { ...partner, role: 'ADMIN' } });
    await useAuthStore.getState().hydrate();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(mockClearToken).toHaveBeenCalled();
  });

  it('stays signed out when there is no saved token', async () => {
    mockGetToken.mockResolvedValue(null);
    await useAuthStore.getState().hydrate();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(mockApiFetch).not.toHaveBeenCalled();
  });
});

describe('signOut', () => {
  it('empties the previous account\'s jobs and payout details', async () => {
    useAuthStore.setState({ isAuthenticated: true, isHydrating: false, user: partner });
    useJobsStore.setState({ jobs: [{ id: 'j1' } as never] });
    await SecureStore.setItemAsync('fastermall-partner-payout', '{"state":{"number":"0241234567"}}');
    usePayoutStore.setState({ destination: { network: 'MTN', numberMasked: '024*****67' }, loaded: true });

    await useAuthStore.getState().signOut();

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useJobsStore.getState().jobs).toEqual([]);
    expect(usePayoutStore.getState().destination).toBeNull();
    expect(await SecureStore.getItemAsync('fastermall-partner-payout')).toBeNull();
  });

  it('tells the server, so the session ends there too and this phone stops getting pushes', async () => {
    useAuthStore.setState({ isAuthenticated: true, isHydrating: false, user: partner });
    mockApiFetch.mockResolvedValue({ success: true, data: { loggedOut: true } });
    const order: string[] = [];
    mockApiFetch.mockImplementation(async (path: string) => void order.push(path));
    mockClearToken.mockImplementation(async () => void order.push('clear'));

    await useAuthStore.getState().signOut();

    expect(order.slice(0, 2)).toEqual(['/staff/logout', 'clear']);
    expect(mockApiFetch.mock.calls[0][1]).toMatchObject({ method: 'POST' });
  });

  it('still signs out on the phone when the server cannot be reached', async () => {
    useAuthStore.setState({ isAuthenticated: true, isHydrating: false, user: partner });
    mockApiFetch.mockRejectedValue(new ApiError("Can't reach Fastermall.", 0));

    await useAuthStore.getState().signOut();

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(mockClearToken).toHaveBeenCalled();
  });

  it('leaves device preferences alone', async () => {
    const { useNavStyleStore } = require('@/src/stores/navStyleStore');
    useNavStyleStore.setState({ navStyle: 'compact' });
    await useAuthStore.getState().signOut();
    expect(useNavStyleStore.getState().navStyle).toBe('compact');
  });
});

describe('expireSession (the server rejected the saved token)', () => {
  it('signs out, remembers why, and wipes the account data', async () => {
    useAuthStore.setState({ isAuthenticated: true, isHydrating: false, user: partner });
    usePayoutStore.setState({ destination: { network: 'MTN', numberMasked: '024*****67' }, loaded: true });

    await useAuthStore.getState().expireSession();

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().sessionExpired).toBe(true);
    expect(mockClearToken).toHaveBeenCalled();
    expect(usePayoutStore.getState().destination).toBeNull();
  });

  it('does nothing when already signed out', async () => {
    await useAuthStore.getState().expireSession();
    expect(mockClearToken).not.toHaveBeenCalled();
  });

  it('is cleared by a fresh sign-in', async () => {
    useAuthStore.setState({ sessionExpired: true });
    mockApiFetch
      .mockResolvedValueOnce({ success: true, data: { accessToken: 't' } })
      .mockResolvedValueOnce({ success: true, data: partner });
    await useAuthStore.getState().signIn('a@b.co', 'pw');
    expect(useAuthStore.getState().sessionExpired).toBe(false);
  });
});

describe('signIn', () => {
  it('keeps the refresh token, so the session can be renewed without signing in again', async () => {
    mockApiFetch
      .mockResolvedValueOnce({ success: true, data: { accessToken: 't', refreshToken: 'r' } })
      .mockResolvedValueOnce({ success: true, data: partner });

    await useAuthStore.getState().signIn('a@b.co', 'pw');

    expect(mockSaveSession).toHaveBeenCalledWith('t', 'r');
  });
});

describe('signIn as a different account', () => {
  it('wipes the last account\'s data before the new one sees it', async () => {
    await AsyncStorage.setItem('@fastermall_delivery_last_user', 'someone-else');
    usePayoutStore.setState({ destination: { network: 'MTN', numberMasked: '024*****67' }, loaded: true });
    mockApiFetch
      .mockResolvedValueOnce({ success: true, data: { accessToken: 't' } })
      .mockResolvedValueOnce({ success: true, data: partner });

    await useAuthStore.getState().signIn('a@b.co', 'pw');

    expect(usePayoutStore.getState().destination).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
  });

  it('keeps the data when the same partner signs back in', async () => {
    await AsyncStorage.setItem('@fastermall_delivery_last_user', 'u1');
    usePayoutStore.setState({ destination: { network: 'MTN', numberMasked: '024*****67' }, loaded: true });
    mockApiFetch
      .mockResolvedValueOnce({ success: true, data: { accessToken: 't' } })
      .mockResolvedValueOnce({ success: true, data: partner });

    await useAuthStore.getState().signIn('a@b.co', 'pw');

    expect(usePayoutStore.getState().destination).toEqual({ network: 'MTN', numberMasked: '024*****67' });
  });
});
