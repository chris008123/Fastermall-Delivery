/* eslint-disable import/first -- jest.mock() must come before the imports it replaces */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
const mockSecureDelete = jest.fn(async () => undefined);
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: (...a: unknown[]) => mockSecureDelete(...(a as [])),
}));
const mockFetchDestination = jest.fn();
const mockSaveDestination = jest.fn();
const mockRemoveDestination = jest.fn();
jest.mock('@/src/services/wallet', () => ({
  fetchPayoutDestination: (...a: unknown[]) => mockFetchDestination(...a),
  savePayoutDestination: (...a: unknown[]) => mockSaveDestination(...a),
  removePayoutDestination: (...a: unknown[]) => mockRemoveDestination(...a),
}));

import { LEGACY_PAYOUT_KEY, usePayoutStore } from '@/src/stores/payoutStore';

const dest = { network: 'MTN' as const, numberMasked: '024*****67' };

beforeEach(() => {
  jest.clearAllMocks();
  usePayoutStore.setState(usePayoutStore.getInitialState(), true);
});

describe('payoutStore', () => {
  it('loads the payout number from the server', async () => {
    mockFetchDestination.mockResolvedValueOnce(dest);
    await usePayoutStore.getState().load();
    expect(usePayoutStore.getState()).toMatchObject({ destination: dest, loaded: true, error: null });
  });

  it('deletes the full number an older app version kept on the phone', async () => {
    mockFetchDestination.mockResolvedValueOnce(null);
    await usePayoutStore.getState().load();
    expect(mockSecureDelete).toHaveBeenCalledWith(LEGACY_PAYOUT_KEY);
  });

  it('keeps an error to show when loading fails', async () => {
    mockFetchDestination.mockRejectedValueOnce(new Error("Can't reach Fastermall."));
    await usePayoutStore.getState().load();
    expect(usePayoutStore.getState()).toMatchObject({ destination: null, loaded: false, error: "Can't reach Fastermall." });
  });

  it('saves on the server and shows what the server kept', async () => {
    mockSaveDestination.mockResolvedValueOnce(dest);
    await usePayoutStore.getState().save('MTN', '0241234567', 'pw');
    expect(mockSaveDestination).toHaveBeenCalledWith('MTN', '0241234567', 'pw');
    expect(usePayoutStore.getState().destination).toEqual(dest);
  });

  it('leaves the old number in place when saving fails', async () => {
    usePayoutStore.setState({ destination: dest, loaded: true });
    mockSaveDestination.mockRejectedValueOnce(new Error('Wrong password'));
    await expect(usePayoutStore.getState().save('Telecel', '0201234567', 'bad')).rejects.toThrow('Wrong password');
    expect(usePayoutStore.getState().destination).toEqual(dest);
  });

  it('removes on the server', async () => {
    usePayoutStore.setState({ destination: dest, loaded: true });
    mockRemoveDestination.mockResolvedValueOnce(undefined);
    await usePayoutStore.getState().remove('pw');
    expect(mockRemoveDestination).toHaveBeenCalledWith('pw');
    expect(usePayoutStore.getState().destination).toBeNull();
  });
});
