/* eslint-disable import/first -- jest.mock() must come before the imports it replaces */
// H2: a rider pays the restaurant for a food order. The app tells the server
// (PAY_VENDOR) so the food total is paid back into their balance: on delivery
// automatically, after an admin's check if the delivery fails.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));
const mockApiFetch = jest.fn();
jest.mock('@/src/services/api', () => {
  const actual = jest.requireActual('@/src/services/api');
  return { ...actual, apiFetch: (...a: unknown[]) => mockApiFetch(...a) };
});
jest.mock('@/src/stores/partnerStore', () => ({
  usePartnerStore: { getState: () => ({ mode: 'FOOD' }) },
}));

import { useJobsStore } from '@/src/stores/jobsStore';
import { toLedgerEntry } from '@/src/services/wallet';
import { isRestaurantPayback, vendorPaymentInfo } from '@/src/utils/vendorPayment';
import type { Job } from '@/src/types/job';

const order = { id: 'o1', type: 'FOOD' as const, totalAmount: '62.50', deliveryFee: '12.50' };

describe('vendorPaymentInfo', () => {
  it('a food job: the food total without the delivery fee', () => {
    expect(vendorPaymentInfo({ status: 'EN_ROUTE_TO_PICKUP', order })).toEqual({ amount: 50, recorded: false, reimbursed: false });
  });

  it('uses what the server recorded once the rider paid', () => {
    expect(vendorPaymentInfo({ status: 'PICKED_UP', order, vendorPaidAmount: '48.00' })).toEqual({ amount: 48, recorded: true, reimbursed: false });
  });

  it('knows when it has been paid back', () => {
    expect(vendorPaymentInfo({ status: 'DELIVERED', order, vendorPaidAmount: '50', vendorReimbursedAt: '2026-12-05T10:00:00Z' })?.reimbursed).toBe(true);
  });

  it('the server on PAY_VENDOR has recorded it', () => {
    expect(vendorPaymentInfo({ status: 'PAY_VENDOR', order })?.recorded).toBe(true);
  });

  it('nothing for marketplace or laundry, or without the totals', () => {
    expect(vendorPaymentInfo({ status: 'EN_ROUTE_TO_PICKUP', order: { ...order, type: 'MARKETPLACE' } })).toBeNull();
    expect(vendorPaymentInfo({ status: 'EN_ROUTE_TO_PICKUP', order: null })).toBeNull();
    expect(vendorPaymentInfo({ status: 'EN_ROUTE_TO_PICKUP', order: { type: 'FOOD' } })).toBeNull();
  });
});

describe('restaurant pay-backs in the wallet', () => {
  const earning = { id: 'e1', type: 'EARNING', amountPesewas: 5000, feePesewas: 0, currency: 'GHS', status: 'COMPLETED', createdAt: '2026-12-05T10:00:00Z' };

  it('shown as a reimbursement, not an earning', () => {
    const e = toLedgerEntry({ ...earning, note: 'Restaurant paid for delivery d1' } as never);
    expect(e.type).toBe('REIMBURSEMENT');
    expect(e.note).toBe('Restaurant payment paid back');
    expect(isRestaurantPayback('Restaurant paid for delivery d1')).toBe(true);
  });

  it('ordinary earnings stay earnings', () => {
    expect(toLedgerEntry({ ...earning, note: 'Delivery fee' } as never).type).toBe('EARNING');
    expect(isRestaurantPayback(null)).toBe(false);
  });
});

describe('marking the restaurant paid', () => {
  const job = (over: Partial<Job> = {}): Job =>
    ({
      id: 'd1', type: 'FOOD', stage: 'PAY_VENDOR', partnerMode: 'FOOD',
      startCoordinate: { latitude: 0, longitude: 0 },
      pickup: { label: 'Kitchen', sub: 'Pickup', coordinate: { latitude: 0, longitude: 0 } },
      dropoff: { label: 'Hall', sub: 'Ama', coordinate: { latitude: 0, longitude: 0 } },
      distanceKm: 1, etaMinutes: 0, deliveryFee: 12.5, itemsSummary: '1x Rice', customerName: 'Ama', deliveryCode: '',
      createdAt: '2026-12-05T10:00:00Z', vendorPayoutAmount: 50, vendorPaymentRecorded: false, ...over,
    }) as Job;
  const delivery = (status: string) => ({ success: true, data: { id: 'd1', status, createdAt: '2026-12-05T10:00:00Z', order } });

  beforeEach(() => {
    mockApiFetch.mockReset();
  });
  // After PICKED_UP the store loads the partner store with a dynamic
  // import(), which jest can't run; the calls sent are what matter here.
  const advance = () => useJobsStore.getState().advanceStage('d1').catch((e: Error) => {
    if (!/dynamic import/.test(e.message)) throw e;
  });

  it('tells the server it paid (PAY_VENDOR), then that it collected the food', async () => {
    mockApiFetch.mockResolvedValueOnce(delivery('PAY_VENDOR')).mockResolvedValueOnce(delivery('PICKED_UP'));
    useJobsStore.setState({ jobs: [job()] });
    await advance();
    const sent = mockApiFetch.mock.calls.map((c) => JSON.parse(c[1].body).status);
    expect(sent).toEqual(['PAY_VENDOR', 'PICKED_UP']);
    expect(useJobsStore.getState().jobs[0].vendorPaymentRecorded).toBe(true);
  });

  it('a job the server already has on PAY_VENDOR only sends PICKED_UP', async () => {
    mockApiFetch.mockResolvedValueOnce(delivery('PICKED_UP'));
    useJobsStore.setState({ jobs: [job({ vendorPaymentRecorded: true })] });
    await advance();
    expect(mockApiFetch.mock.calls.map((c) => JSON.parse(c[1].body).status)).toEqual(['PICKED_UP']);
  });

  it('a retry after PICKED_UP failed does not send PAY_VENDOR again', async () => {
    mockApiFetch.mockResolvedValueOnce(delivery('PAY_VENDOR')).mockRejectedValueOnce(new Error('offline'));
    useJobsStore.setState({ jobs: [job()] });
    await expect(useJobsStore.getState().advanceStage('d1')).rejects.toThrow('offline');
    expect(useJobsStore.getState().jobs[0].vendorPaymentRecorded).toBe(true);

    mockApiFetch.mockResolvedValueOnce(delivery('PICKED_UP'));
    await advance();
    expect(JSON.parse(mockApiFetch.mock.calls[2][1].body).status).toBe('PICKED_UP');
    expect(mockApiFetch).toHaveBeenCalledTimes(3);
  });
});
