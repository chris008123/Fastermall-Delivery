import { create } from 'zustand';
import { ApiError } from '@/src/services/api';
import { fetchLedger, fetchWallet, newIdempotencyKey, requestCashOut, type Wallet } from '@/src/services/wallet';
import { usePayoutStore } from '@/src/stores/payoutStore';
import type { LedgerEntry } from '@/src/types/wallet';
import { formatCurrency } from '@/src/utils/money';

interface WalletState {
  /** The server's figures. Null until the first load. */
  wallet: Wallet | null;
  ledger: LedgerEntry[];
  isLoading: boolean;
  error: string | null;
  cashingOut: boolean;
  /**
   * The key of a cash-out whose answer never arrived. The next try sends it
   * again, so the server returns the first result instead of paying twice.
   */
  pendingKey: string | null;

  loadWallet: () => Promise<void>;
  /** Cashes out the whole balance less the fee. Resolves to the pesewas asked for. */
  cashOut: () => Promise<number>;
}

/** What a cash-out asks for: everything owed less the fee, or 0 if that is below the minimum. */
export function cashOutAmountPesewas(wallet: Wallet | null): number {
  if (!wallet) return 0;
  const amount = wallet.balancePesewas - wallet.cashOutFeePesewas;
  return amount >= wallet.minCashOutPesewas && amount > 0 ? amount : 0;
}

/**
 * The partner's money, as the server keeps it. The app never works out a
 * balance or records a cash-out itself: it asks, then reloads.
 */
export const useWalletStore = create<WalletState>((set, get) => ({
  wallet: null,
  ledger: [],
  isLoading: false,
  error: null,
  cashingOut: false,
  pendingKey: null,

  loadWallet: async () => {
    set({ isLoading: true, error: null });
    try {
      const [wallet, ledger] = await Promise.all([fetchWallet(), fetchLedger()]);
      set({ wallet, ledger, isLoading: false });
      usePayoutStore.setState({ destination: wallet.destination, loaded: true, error: null });
    } catch (error) {
      set({ isLoading: false, error: error instanceof Error ? error.message : 'Unable to load wallet data.' });
    }
  },

  cashOut: async () => {
    const { wallet } = get();
    const amount = cashOutAmountPesewas(wallet);
    if (!wallet) throw new Error("Your wallet hasn't loaded yet. Pull down to refresh.");
    if (!amount) throw new Error(`The smallest cash-out is ${formatCurrency(wallet.minCashOutPesewas / 100)}.`);

    const key = get().pendingKey ?? newIdempotencyKey();
    set({ cashingOut: true, pendingKey: key });
    try {
      await requestCashOut(amount, key);
      set({ pendingKey: null });
      await get().loadWallet();
      return amount;
    } catch (error) {
      // Status 0: no answer, so it may have gone through. Keep the key so a
      // retry is the same request. Any real answer means start fresh.
      if (!(error instanceof ApiError && error.status === 0)) set({ pendingKey: null });
      throw error;
    } finally {
      set({ cashingOut: false });
    }
  },
}));

export function selectReimbursedTotal(ledger: LedgerEntry[]) {
  return ledger
    .filter((entry) => entry.type === 'REIMBURSEMENT')
    .reduce((sum, entry) => sum + entry.amount, 0);
}
