import { Share } from 'react-native';
import { apiFetch } from '@/src/services/api';

// The partner's own data (servers from Dec 2026):
//   GET  /staff/me/data-export            everything stored about them, as JSON
//   POST /staff/me/deletion-request { password }
//        deletes the account at once. Refused (409) while carrying a
//        delivery (DELIVERIES_IN_PROGRESS), with a cash-out waiting
//        (CASH_OUT_PENDING) or while still owed money (BALANCE_REMAINING);
//        a wrong password is 400 INVALID_CURRENT_PASSWORD.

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

/** Deletes the account. The caller signs out afterwards. */
export async function deleteMyAccount(password: string): Promise<void> {
  await apiFetch('/staff/me/deletion-request', { method: 'POST', body: JSON.stringify({ password }) });
}
