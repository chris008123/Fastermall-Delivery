import { create } from 'zustand';
import { apiFetch } from '@/src/services/api';
import type { PartnerMode } from '@/src/types/job';
import { normalizePlate } from '@/src/utils/plate';

interface PartnerState {
  name: string;
  mode: PartnerMode;
  vehiclePlate: string | null;
  isAvailable: boolean;
  profileId: string | null;
  setAvailable: (available: boolean) => Promise<void>;
  setMode: (mode: PartnerMode) => void;
  /**
   * Saves a new plate on the server (PATCH /logistics/me). A new plate means
   * a different vehicle, so the server sends the approved vehicle registration
   * and insurance back for a new upload: `documentsReset` lists them. Throws
   * the server's message when it refuses, e.g. while a delivery is running.
   */
  setVehiclePlate: (plate: string) => Promise<{ documentsReset: string[] }>;
  loadProfile: () => Promise<void>;
}

interface StaffProfile {
  id: string;
  fullName: string;
  role: string;
  deliveryProfile?: {
    id: string;
    type: PartnerMode;
    isAvailable: boolean;
    vehiclePlate: string | null;
  } | null;
}

export const usePartnerStore = create<PartnerState>((set) => ({
  name: '',
  mode: 'WALKING',
  vehiclePlate: null,
  isAvailable: false,
  profileId: null,

  loadProfile: async () => {
    const response = await apiFetch<StaffProfile | { data: StaffProfile }>(
      '/staff/me',
    );

    // The backend wraps every body as `{ success, data }` (authStore reads
    // /staff/me the same way); fall back to an unwrapped body.
    const profile: StaffProfile =
      'data' in response && response.data ? response.data : (response as StaffProfile);

    const deliveryProfile = profile.deliveryProfile;

    if (!deliveryProfile) {
      throw new Error(
        'This staff account does not have a delivery partner profile.',
      );
    }

    set({
      name: profile.fullName,
      mode: deliveryProfile.type,
      isAvailable: deliveryProfile.isAvailable,
      vehiclePlate: deliveryProfile.vehiclePlate,
      profileId: deliveryProfile.id,
    });
  },

  setAvailable: async (available) => {
    const previous = usePartnerStore.getState().isAvailable;

    set({
      isAvailable: available,
    });

    try {
      await apiFetch('/logistics/me', {
        method: 'PATCH',
        body: JSON.stringify({
          isAvailable: available,
        }),
      });

    } catch (error) {
      set({
        isAvailable: previous,
      });

      throw error;
    }
  },

  setMode: (mode) =>
    set({
      mode,
    }),

  setVehiclePlate: async (plate) => {
    const vehiclePlate = normalizePlate(plate);
    if (vehiclePlate === usePartnerStore.getState().vehiclePlate) return { documentsReset: [] };

    const response = await apiFetch<unknown>('/logistics/me', {
      method: 'PATCH',
      body: JSON.stringify({ vehiclePlate }),
    });

    const body = (response && typeof response === 'object' && 'data' in response
      ? (response as { data: unknown }).data
      : response) as { vehiclePlate?: unknown; reverification?: { documentsReset?: unknown } } | null;

    set({ vehiclePlate: typeof body?.vehiclePlate === 'string' && body.vehiclePlate ? body.vehiclePlate : vehiclePlate });

    const reset = body?.reverification?.documentsReset;
    return { documentsReset: Array.isArray(reset) ? reset.filter((d): d is string => typeof d === 'string') : [] };
  },
}));
