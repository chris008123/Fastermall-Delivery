import { create } from 'zustand';
import { secureStateStorage } from '@/src/services/secureStorage';
import {
  fetchPayoutDestination,
  removePayoutDestination,
  savePayoutDestination,
  type MomoNetwork,
  type PayoutDestination,
} from '@/src/services/wallet';

export type { MomoNetwork, PayoutDestination };

/** Where older app versions kept the full number on the phone. Deleted on load. */
export const LEGACY_PAYOUT_KEY = 'fastermall-partner-payout';

interface PayoutState {
  /** The mobile money number cash-outs go to, as the server keeps it (masked). */
  destination: PayoutDestination | null;
  /** True once the server has answered, so "no number yet" can be told apart from "not loaded". */
  loaded: boolean;
  isLoading: boolean;
  error: string | null;
  load: () => Promise<void>;
  /** Throws the server's error (wrong password, bad number) for the form to show. */
  save: (network: MomoNetwork, number: string, password: string) => Promise<void>;
  remove: (password: string) => Promise<void>;
}

/** The payout number lives on the server, so it follows the partner across
 * phones and is the one admins actually pay. Nothing is kept on the device. */
export const usePayoutStore = create<PayoutState>()((set) => ({
  destination: null,
  loaded: false,
  isLoading: false,
  error: null,

  load: async () => {
    set({ isLoading: true, error: null });
    void secureStateStorage.removeItem(LEGACY_PAYOUT_KEY);
    try {
      const destination = await fetchPayoutDestination();
      set({ destination, loaded: true, isLoading: false });
    } catch (error) {
      set({ isLoading: false, error: error instanceof Error ? error.message : 'Could not load your payout number.' });
    }
  },

  save: async (network, number, password) => {
    const destination = await savePayoutDestination(network, number, password);
    set({ destination, loaded: true, error: null });
  },

  remove: async (password) => {
    await removePayoutDestination(password);
    set({ destination: null, loaded: true, error: null });
  },
}));

// The number rules live in utils/momo so they can be tested on their own;
// re-exported here so existing imports keep working.
export { isValidMomoNumber, maskMomoNumber } from '@/src/utils/momo';
