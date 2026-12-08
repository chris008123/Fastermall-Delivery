import { Share } from 'react-native';
import { apiFetch } from '@/src/services/api';

// The partner's own data (servers from Dec 2026):
//   GET  /staff/me/data-export            everything stored about them, as JSON
//   GET    /staff/me/deletion-request        is a deletion pending, and when
//   POST   /staff/me/deletion-request { password }
//          deletes the account 48 hours later unless cancelled. Refused
//          (409) while carrying a delivery (DELIVERIES_IN_PROGRESS). Money
//          still owed is paid first (since 4 Dec 2026): the whole balance
//          becomes one last cash-out to the payout number and the deletion
//          waits until it is paid. Without a payout number: 400
//          NO_PAYOUT_DESTINATION. A wrong password is 400
//          INVALID_CURRENT_PASSWORD.
//   DELETE /staff/me/deletion-request        cancels it

type Wrapped<T> = { success?: boolean; data?: T };
const unwrap = <T,>(r: T | Wrapped<T>): T =>
  r && typeof r === 'object' && 'data' in (r as Wrapped<T>) && (r as Wrapped<T>).success !== undefined ? ((r as Wrapped<T>).data as T) : (r as T);

/** Fetches the export and opens the share sheet so the partner can save or send it. */
export async function exportMyData(): Promise<'shared' | 'dismissed'> {
  const data = unwrap(await apiFetch<unknown>('/staff/me/data-export'));
  const json = JSON.stringify(data, null, 2);
  const result = await Share.share({ title: 'My Fastermall partner data', message: json });
  return result.action === Share.sharedAction ? 'shared' : 'dismissed';
}

export interface DeletionStatus {
  requested: boolean;
  requestedAt: string | null;
  /** When the account will be deleted (48 hours after the request). */
  scheduledFor: string | null;
  /** Requests made by older app versions only: always false now. */
  forfeitsBalance: boolean;
  /** What the partner is still owed, in pesewas. */
  balancePesewas: number;
  /** The deletion waits for a cash-out to be paid. */
  waitingForCashOut?: boolean;
  /** Answer to a new request: the last cash-out of what is owed, if any. */
  finalCashOut?: { amountPesewas: number } | null;
}

export async function getDeletionStatus(): Promise<DeletionStatus> {
  return unwrap(await apiFetch<DeletionStatus | Wrapped<DeletionStatus>>('/staff/me/deletion-request'));
}

/**
 * Asks for the account to be deleted. It happens 48 hours later unless
 * cancelled, and not before what the partner is owed has been paid.
 */
export async function requestDeletion(password: string): Promise<DeletionStatus> {
  return unwrap(
    await apiFetch<DeletionStatus | Wrapped<DeletionStatus>>('/staff/me/deletion-request', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  );
}

export async function cancelDeletion(): Promise<DeletionStatus> {
  return unwrap(await apiFetch<DeletionStatus | Wrapped<DeletionStatus>>('/staff/me/deletion-request', { method: 'DELETE' }));
}
