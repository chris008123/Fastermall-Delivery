/* eslint-disable import/first -- jest.mock() must come before the imports it replaces */
// The plate number used to be changed on the phone only: it never reached the
// server and was gone the next time the app opened. It is now saved with
// PATCH /logistics/me { vehiclePlate }.
const mockApiFetch = jest.fn();
jest.mock('@/src/services/api', () => {
  const actual = jest.requireActual('@/src/services/api');
  return { ...actual, apiFetch: (...a: unknown[]) => mockApiFetch(...a) };
});
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

import { ApiError } from '@/src/services/api';
import { usePartnerStore } from '@/src/stores/partnerStore';
import { normalizePlate, plateProblem } from '@/src/utils/plate';

describe('normalizePlate', () => {
  it('is in capitals with single spaces, the way the server stores it', () => {
    expect(normalizePlate('  as  4471-24 ')).toBe('AS 4471-24');
  });
});

describe('plateProblem (the server\'s rule)', () => {
  it('accepts 3 to 15 letters, numbers, spaces or dashes', () => {
    expect(plateProblem('AS 4471-24')).toBeNull();
    expect(plateProblem('gr-1234-20')).toBeNull();
    expect(plateProblem('M-24-GR 1234')).toBeNull();
  });

  it('refuses anything else, in words a rider understands', () => {
    expect(plateProblem('')).toMatch(/enter/i);
    expect(plateProblem('AB')).toMatch(/3 to 15/);
    expect(plateProblem('ABCDEFGHIJKLMNOP')).toMatch(/3 to 15/);
    expect(plateProblem('AS/4471')).toMatch(/letters, numbers/i);
    expect(plateProblem('-AS 4471')).toMatch(/letter or a number/i);
  });
});

describe('saving the plate', () => {
  beforeEach(() => {
    mockApiFetch.mockReset();
    usePartnerStore.setState({ vehiclePlate: 'AS 1111-20', mode: 'MOTORCYCLE' });
  });

  it('sends it to the server and keeps what the server saved', async () => {
    mockApiFetch.mockResolvedValue({
      success: true,
      data: { vehiclePlate: 'AS 4471-24', reverification: { required: true, documentsReset: ['VEHICLE_REGISTRATION', 'INSURANCE'] } },
    });

    const result = await usePartnerStore.getState().setVehiclePlate(' as 4471-24 ');

    expect(mockApiFetch).toHaveBeenCalledWith('/logistics/me', { method: 'PATCH', body: JSON.stringify({ vehiclePlate: 'AS 4471-24' }) });
    expect(usePartnerStore.getState().vehiclePlate).toBe('AS 4471-24');
    expect(result.documentsReset).toEqual(['VEHICLE_REGISTRATION', 'INSURANCE']);
  });

  it('no documents to upload again when the server reset none', async () => {
    mockApiFetch.mockResolvedValue({ success: true, data: { vehiclePlate: 'AS 4471-24' } });
    expect((await usePartnerStore.getState().setVehiclePlate('AS 4471-24')).documentsReset).toEqual([]);
  });

  it('keeps the old plate when the server refuses (for example during a delivery)', async () => {
    mockApiFetch.mockRejectedValue(new ApiError('Finish your current deliveries before changing your vehicle', 409, {}, 'ACTIVE_DELIVERIES'));

    await expect(usePartnerStore.getState().setVehiclePlate('AS 4471-24')).rejects.toThrow('Finish your current deliveries');
    expect(usePartnerStore.getState().vehiclePlate).toBe('AS 1111-20');
  });

  it('does not call the server for the same plate', async () => {
    await expect(usePartnerStore.getState().setVehiclePlate('as 1111-20')).resolves.toEqual({ documentsReset: [] });
    expect(mockApiFetch).not.toHaveBeenCalled();
  });
});
