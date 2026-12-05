/* eslint-disable import/first -- jest.mock() must come before the imports it replaces */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));
const mockFetchWallet = jest.fn();
const mockFetchLedger = jest.fn();
const mockRequestCashOut = jest.fn();
let mockKeyCount = 0;
jest.mock('@/src/services/wallet', () => ({
  fetchWallet: (...a: unknown[]) => mockFetchWallet(...a),
  fetchLedger: (...a: unknown[]) => mockFetchLedger(...a),
  requestCashOut: (...a: unknown[]) => mockRequestCashOut(...a),
  newIdempotencyKey: () => `key-0000000${++mockKeyCount}`,
}));

import { ApiError } from '@/src/services/api';
import { usePayoutStore } from '@/src/stores/payoutStore';
import { cashOutAmountPesewas, useWalletStore } from '@/src/stores/walletStore';

const wallet = {
  balancePesewas: 10050,
  pendingPesewas: 0,
  paidOutPesewas: 0,
  minCashOutPesewas: 1000,
  cashOutFeePesewas: 50,
  destination: { network: 'MTN' as const, numberMasked: '024*****67' },
};

beforeEach(() => {
  jest.clearAllMocks();
  mockKeyCount = 0;
  useWalletStore.setState(useWalletStore.getInitialState(), true);
  usePayoutStore.setState(usePayoutStore.getInitialState(), true);
  mockFetchWallet.mockResolvedValue(wallet);
  mockFetchLedger.mockResolvedValue([]);
});

describe('cashOutAmountPesewas', () => {
  it('is the whole balance less the fee', () => {
    expect(cashOutAmountPesewas(wallet)).toBe(10000);
  });

  it('is 0 when that is below the smallest cash-out', () => {
    expect(cashOutAmountPesewas({ ...wallet, balancePesewas: 1040 })).toBe(0);
    expect(cashOutAmountPesewas(null)).toBe(0);
  });
});

describe('loadWallet', () => {
  it('takes the balance and activity from the server', async () => {
    const entry = { id: 'e1', type: 'EARNING', amount: 15, note: 'Delivery earning', createdAt: '2026-12-01T10:00:00Z' };
    mockFetchLedger.mockResolvedValueOnce([entry]);

    await useWalletStore.getState().loadWallet();

    expect(useWalletStore.getState()).toMatchObject({ wallet, ledger: [entry], isLoading: false, error: null });
  });

  it('shares the payout number with the payout store', async () => {
    await useWalletStore.getState().loadWallet();
    expect(usePayoutStore.getState()).toMatchObject({ destination: wallet.destination, loaded: true });
  });

  it('keeps the last figures and an error when the server cannot be reached', async () => {
    useWalletStore.setState({ wallet });
    mockFetchWallet.mockRejectedValueOnce(new ApiError("Can't reach Fastermall.", 0));

    await useWalletStore.getState().loadWallet();

    expect(useWalletStore.getState()).toMatchObject({ wallet, error: "Can't reach Fastermall." });
  });
});

describe('cashOut', () => {
  beforeEach(() => useWalletStore.setState({ wallet }));

  it('asks the server for the whole balance less the fee, then reloads', async () => {
    mockRequestCashOut.mockResolvedValueOnce({ id: 'c1', status: 'PENDING' });

    const amount = await useWalletStore.getState().cashOut();

    expect(amount).toBe(10000);
    expect(mockRequestCashOut).toHaveBeenCalledWith(10000, 'key-00000001');
    expect(mockFetchWallet).toHaveBeenCalled();
    expect(useWalletStore.getState().cashingOut).toBe(false);
  });

  it('retries with the same key when the answer never arrived, so it cannot pay twice', async () => {
    mockRequestCashOut.mockRejectedValueOnce(new ApiError('The server took too long to respond.', 0));
    await expect(useWalletStore.getState().cashOut()).rejects.toThrow('took too long');

    mockRequestCashOut.mockResolvedValueOnce({ id: 'c1', status: 'PENDING' });
    await useWalletStore.getState().cashOut();

    expect(mockRequestCashOut.mock.calls.map((c) => c[1])).toEqual(['key-00000001', 'key-00000001']);
  });

  it('uses a new key after the server said no', async () => {
    mockRequestCashOut.mockRejectedValueOnce(new ApiError('Add a payout destination before cashing out', 400, {}, 'NO_PAYOUT_DESTINATION'));
    await expect(useWalletStore.getState().cashOut()).rejects.toMatchObject({ code: 'NO_PAYOUT_DESTINATION' });

    mockRequestCashOut.mockResolvedValueOnce({ id: 'c1', status: 'PENDING' });
    await useWalletStore.getState().cashOut();

    expect(mockRequestCashOut.mock.calls.map((c) => c[1])).toEqual(['key-00000001', 'key-00000002']);
  });

  it('does not ask when the balance is too low', async () => {
    useWalletStore.setState({ wallet: { ...wallet, balancePesewas: 900 } });
    await expect(useWalletStore.getState().cashOut()).rejects.toThrow(/smallest cash-out/i);
    expect(mockRequestCashOut).not.toHaveBeenCalled();
  });
});
