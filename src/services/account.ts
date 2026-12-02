import { Share } from 'react-native';
import { apiFetch } from '@/src/services/api';

// The partner's own data (servers from Dec 2026):
//   GET  /staff/me/data-export            everything stored about them, as JSON
//   GET    /staff/me/deletion-request        is a deletion pending, and when
//   POST   /staff/me/deletion-request { password, acceptLoseBalance? }
//          deletes the account 48 hours later unless cancelled. Refused
//          (409) while carrying a delivery (DELIVERIES_IN_PROGRESS) or with a
//          cash-out waiting (CASH_OUT_PENDING); while still owed money
//          (BALANCE_REMAINING) until the partner agrees to lose it. A wrong
//          password is 400 INVALID_CURRENT_PASSWORD.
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
  forfeitsBalance: boolean;
  /** What the partner is still owed, in pesewas. */
  balancePesewas: number;
}

export async function getDeletionStatus(): Promise<DeletionStatus> {
  return unwrap(await apiFetch<DeletionStatus | Wrapped<DeletionStatus>>('/staff/me/deletion-request'));
}

/**
 * Asks for the account to be deleted. It happens 48 hours later unless
 * cancelled. When money is still owed, `acceptLoseBalance` must be true
 * (the partner agreed to lose it).
 */
export async function requestDeletion(password: string, acceptLoseBalance: boolean): Promise<DeletionStatus> {
  return unwrap(
    await apiFetch<DeletionStatus | Wrapped<DeletionStatus>>('/staff/me/deletion-request', {
      method: 'POST',
      body: JSON.stringify({ password, ...(acceptLoseBalance ? { acceptLoseBalance: true } : {}) }),
    }),
  );
}

export async function cancelDeletion(): Promise<DeletionStatus> {
  return unwrap(await apiFetch<DeletionStatus | Wrapped<DeletionStatus>>('/staff/me/deletion-request', { method: 'DELETE' }));
}
