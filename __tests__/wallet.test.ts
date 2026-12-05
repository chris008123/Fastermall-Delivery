/* eslint-disable import/first -- jest.mock() must come before the imports it replaces */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));
const mockApiFetch = jest.fn();
jest.mock('@/src/services/api', () => ({
  ...jest.requireActual('@/src/services/api'),
  apiFetch: (...a: unknown[]) => mockApiFetch(...a),
}));

import { ApiError } from '@/src/services/api';
import {
  fetchLedger,
  fetchPayoutDestination,
  fetchWallet,
  newIdempotencyKey,
  removePayoutDestination,
  requestCashOut,
  savePayoutDestination,
  toLedgerEntry,
} from '@/src/services/wallet';

const wrap = <T,>(data: T) => ({ success: true, data });

beforeEach(() => mockApiFetch.mockReset());

describe('fetchWallet', () => {
  it('reads the balance, limits and payout number from the server, in cedis', async () => {
    mockApiFetch.mockResolvedValueOnce(
      wrap({
        currency: 'GHS',
        earnedPesewas: 12550,
        pendingPesewas: 2000,
        paidOutPesewas: 500,
        recordedPayoutsPesewas: 0,
        balancePesewas: 10050,
        minCashOutPesewas: 1000,
        cashOutFeePesewas: 0,
        payoutDestination: { network: 'TELECEL', numberMasked: '020*****67' },
      }),
    );

    const wallet = await fetchWallet();

    expect(mockApiFetch).toHaveBeenCalledWith('/logistics/me/wallet');
    expect(wallet).toEqual({
      balancePesewas: 10050,
      pendingPesewas: 2000,
      paidOutPesewas: 500,
      minCashOutPesewas: 1000,
      cashOutFeePesewas: 0,
      destination: { network: 'Telecel', numberMasked: '020*****67' },
    });
  });

  it('has no destination when none is saved', async () => {
    mockApiFetch.mockResolvedValueOnce(
      wrap({ balancePesewas: 0, pendingPesewas: 0, paidOutPesewas: 0, minCashOutPesewas: 1000, cashOutFeePesewas: 0, payoutDestination: null }),
    );
    expect((await fetchWallet()).destination).toBeNull();
  });
});

describe('toLedgerEntry', () => {
  it('turns an earning into a positive entry in cedis', () => {
    expect(
      toLedgerEntry({ id: 'e1', type: 'EARNING', amountPesewas: 1500, feePesewas: 0, status: 'COMPLETED', note: null, createdAt: '2026-12-01T10:00:00Z' }),
    ).toEqual({ id: 'e1', type: 'EARNING', amount: 15, note: 'Delivery earning', status: 'COMPLETED', createdAt: '2026-12-01T10:00:00Z' });
  });

  it('shows a cash-out as money leaving, with where it went and its status', () => {
    expect(
      toLedgerEntry({ id: 'c1', type: 'CASH_OUT', amountPesewas: -5000, feePesewas: 0, status: 'PENDING', note: '024*****67', createdAt: '2026-12-02T10:00:00Z' }),
    ).toEqual({ id: 'c1', type: 'WITHDRAWAL', amount: -50, note: 'Cash-out to 024*****67', status: 'PENDING', createdAt: '2026-12-02T10:00:00Z' });
  });

  it('says why a cash-out failed', () => {
    const entry = toLedgerEntry({ id: 'c2', type: 'CASH_OUT', amountPesewas: -5000, feePesewas: 0, status: 'FAILED', note: 'Wrong number', createdAt: '2026-12-02T10:00:00Z' });
    expect(entry.note).toBe('Cash-out failed: Wrong number');
    expect(entry.status).toBe('FAILED');
  });

  it('shows money an admin sent by hand as a paid withdrawal', () => {
    expect(
      toLedgerEntry({ id: 'p1', type: 'PAYOUT', amountPesewas: -2000, feePesewas: 0, status: 'PAID', note: null, createdAt: '2026-12-03T10:00:00Z' }),
    ).toMatchObject({ type: 'WITHDRAWAL', amount: -20, note: 'Paid to you by Fastermall', status: 'PAID' });
  });
});

describe('fetchLedger', () => {
  it('asks for the newest entries', async () => {
    mockApiFetch.mockResolvedValueOnce(wrap({ entries: [], nextCursor: null }));
    expect(await fetchLedger()).toEqual([]);
    expect(mockApiFetch).toHaveBeenCalledWith('/logistics/me/wallet/ledger?limit=100');
  });
});

describe('requestCashOut', () => {
  it('posts whole pesewas with the idempotency key', async () => {
    mockApiFetch.mockResolvedValueOnce(wrap({ id: 'c1', amountPesewas: 9050, status: 'PENDING' }));

    await requestCashOut(9050, 'key-12345678');

    expect(mockApiFetch).toHaveBeenCalledWith('/logistics/me/cash-out', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-12345678' },
      body: JSON.stringify({ amountPesewas: 9050 }),
    });
  });
});

describe('newIdempotencyKey', () => {
  it('matches what the server accepts and is different each time', () => {
    const a = newIdempotencyKey();
    const b = newIdempotencyKey();
    expect(a).toMatch(/^[A-Za-z0-9._-]{8,128}$/);
    expect(a).not.toBe(b);
  });
});

describe('payout destination', () => {
  it('reads the saved network and masked number', async () => {
    mockApiFetch.mockResolvedValueOnce(wrap({ network: 'AIRTELTIGO', numberMasked: '027*****11' }));
    expect(await fetchPayoutDestination()).toEqual({ network: 'AirtelTigo', numberMasked: '027*****11' });
    expect(mockApiFetch).toHaveBeenCalledWith('/logistics/me/payout-destination');
  });

  it('reads nothing saved as null', async () => {
    mockApiFetch.mockResolvedValueOnce(wrap(null));
    expect(await fetchPayoutDestination()).toBeNull();
  });

  it('saves with the server network name and the password', async () => {
    mockApiFetch.mockResolvedValueOnce(wrap({ network: 'TELECEL', numberMasked: '020*****67' }));

    const saved = await savePayoutDestination('Telecel', '0201234567', 'pw');

    expect(mockApiFetch).toHaveBeenCalledWith('/logistics/me/payout-destination', {
      method: 'PUT',
      body: JSON.stringify({ network: 'TELECEL', number: '0201234567', password: 'pw' }),
    });
    expect(saved).toEqual({ network: 'Telecel', numberMasked: '020*****67' });
  });

  it('removes with the password', async () => {
    mockApiFetch.mockResolvedValueOnce(wrap({ removed: true }));
    await removePayoutDestination('pw');
    expect(mockApiFetch).toHaveBeenCalledWith('/logistics/me/payout-destination', {
      method: 'DELETE',
      body: JSON.stringify({ password: 'pw' }),
    });
  });

  it('passes server errors through unchanged', async () => {
    mockApiFetch.mockRejectedValueOnce(new ApiError('Wrong password', 400, {}, 'INVALID_PASSWORD'));
    await expect(savePayoutDestination('MTN', '0241234567', 'bad')).rejects.toMatchObject({ code: 'INVALID_PASSWORD' });
  });
});
