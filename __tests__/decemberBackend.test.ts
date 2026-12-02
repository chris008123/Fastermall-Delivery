/* eslint-disable import/first -- jest.mock() must come before the imports it replaces */
const mockApiFetch = jest.fn();
class MockApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}
jest.mock('@/src/services/api', () => ({
  apiFetch: (...a: unknown[]) => mockApiFetch(...a),
  ApiError: MockApiError,
  errorCode: (e: unknown) => (e instanceof MockApiError ? e.code : undefined),
}));

import { Share } from 'react-native';
import { cancelDeletion, exportMyData, getDeletionStatus, requestDeletion } from '@/src/services/account';
import { parseDemand, peakLabel } from '@/src/services/demand';
import { completeUpload } from '@/src/services/documents';
import { FAILURE_REASON_TEXT } from '@/src/utils/failureReasons';

beforeEach(() => mockApiFetch.mockReset());

describe('document upload: virus check', () => {
  const noWait = () => Promise.resolve();

  it('retries while the scanner is briefly down, then succeeds', async () => {
    mockApiFetch
      .mockRejectedValueOnce(new MockApiError('later', 503, 'SCAN_UNAVAILABLE'))
      .mockResolvedValueOnce({ status: 'PENDING' });
    await expect(completeUpload('doc1', noWait)).resolves.toBeUndefined();
    expect(mockApiFetch).toHaveBeenCalledTimes(2);
    expect(mockApiFetch).toHaveBeenCalledWith('/logistics/me/documents/doc1/complete', { method: 'POST' });
  });

  it('gives up after a few tries with a plain message', async () => {
    mockApiFetch.mockRejectedValue(new MockApiError('later', 503, 'SCAN_UNAVAILABLE'));
    await expect(completeUpload('doc1', noWait)).rejects.toThrow('try uploading it again in a few minutes');
    expect(mockApiFetch).toHaveBeenCalledTimes(3);
  });

  it('an infected file is refused at once with the server’s message', async () => {
    mockApiFetch.mockRejectedValue(new MockApiError('This file was refused by our virus check.', 422, 'FILE_INFECTED'));
    await expect(completeUpload('doc1', noWait)).rejects.toThrow('refused by our virus check');
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
  });
});

describe('partner account', () => {
  it('asks for deletion in 48 hours; agreeing to lose what is owed only when needed', async () => {
    const status = { requested: true, requestedAt: 'x', scheduledFor: '2026-12-05T10:00:00Z', forfeitsBalance: false, balancePesewas: 0 };
    mockApiFetch.mockResolvedValue({ success: true, data: status });
    await expect(requestDeletion('secret', false)).resolves.toEqual(status);
    expect(mockApiFetch).toHaveBeenCalledWith('/staff/me/deletion-request', { method: 'POST', body: JSON.stringify({ password: 'secret' }) });
    await requestDeletion('secret', true);
    expect(mockApiFetch).toHaveBeenLastCalledWith('/staff/me/deletion-request', { method: 'POST', body: JSON.stringify({ password: 'secret', acceptLoseBalance: true }) });
  });

  it('reads and cancels a pending deletion', async () => {
    mockApiFetch.mockResolvedValue({ requested: false, requestedAt: null, scheduledFor: null, forfeitsBalance: false, balancePesewas: 2550 });
    await expect(getDeletionStatus()).resolves.toMatchObject({ balancePesewas: 2550 });
    await cancelDeletion();
    expect(mockApiFetch).toHaveBeenLastCalledWith('/staff/me/deletion-request', { method: 'DELETE' });
  });

  it('exports the data and opens the share sheet', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction });
    mockApiFetch.mockResolvedValue({ success: true, data: { account: { id: 's1' } } });
    await expect(exportMyData()).resolves.toBe('shared');
    expect(mockApiFetch).toHaveBeenCalledWith('/staff/me/data-export');
    expect((share.mock.calls[0][0] as { message: string }).message).toContain('"id": "s1"');
  });
});

describe('demand board', () => {
  it('reads the board and fills every hour', () => {
    const b = parseDemand({
      success: true,
      data: {
        generatedAt: '2026-12-02T19:30:00Z',
        openJobs: 2,
        ordersLastHour: 3,
        busiestVendors: [{ vendorId: 'v2', name: 'Gɔbɛ Joint', location: 'Bomso', imageUrl: null, ordersLastHour: 1, waitingJobs: 2 }, { bad: true }],
        busyHours: [{ hour: 12, averageOrders: 2 }, { hour: 19, averageOrders: 3 }],
      },
    });
    expect(b.openJobs).toBe(2);
    expect(b.busiestVendors).toHaveLength(1);
    expect(b.busyHours).toHaveLength(24);
    expect(peakLabel(b.busyHours)).toBe('7–8 PM');
    expect(peakLabel(parseDemand({}).busyHours)).toBeNull();
  });
});

describe('failure reasons', () => {
  it('every reason has words for the admins', () => {
    expect(FAILURE_REASON_TEXT.CUSTOMER_NOT_ANSWERING).toBe("Customer isn't answering");
    expect(Object.values(FAILURE_REASON_TEXT).every((t) => t.length > 0)).toBe(true);
  });
});
