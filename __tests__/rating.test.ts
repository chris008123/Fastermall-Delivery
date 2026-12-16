/* eslint-disable import/first -- jest.mock() must come before the imports it replaces */
// A rider sees only their average from customers, never a single rating.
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
import { fetchMyRating } from '@/src/services/rating';

beforeEach(() => mockApiFetch.mockReset());

describe('fetchMyRating', () => {
  it('reads the average and how many ratings it comes from', async () => {
    mockApiFetch.mockResolvedValue({ success: true, data: { average: 4.6, count: 12 } });
    await expect(fetchMyRating()).resolves.toEqual({ average: 4.6, count: 12 });
    expect(mockApiFetch).toHaveBeenCalledWith('/logistics/me/rating');
  });

  it('is nothing until the server has enough ratings to show', async () => {
    mockApiFetch.mockResolvedValue({ success: true, data: { average: null, count: null } });
    await expect(fetchMyRating()).resolves.toBeNull();
  });

  it('is nothing on a server without the route', async () => {
    mockApiFetch.mockRejectedValue(new ApiError('Not found', 404));
    await expect(fetchMyRating()).resolves.toBeNull();
  });

  it('passes other failures on', async () => {
    mockApiFetch.mockRejectedValue(new ApiError('Server error', 500));
    await expect(fetchMyRating()).rejects.toThrow('Server error');
  });
});
