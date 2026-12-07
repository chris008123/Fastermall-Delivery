import { apiFetch } from '@/src/services/api';
import { isRestaurantPayback } from '@/src/utils/vendorPayment';
import type { LedgerEntry, LedgerStatus } from '@/src/types/wallet';

// The partner's money lives on the server. The app only shows it and asks:
//   GET    /logistics/me/wallet               balance, pending, limits, payout number
//   GET    /logistics/me/wallet/ledger        earnings and cash-outs, newest first
//   POST   /logistics/me/cash-out             { amountPesewas } + Idempotency-Key
//   GET    /logistics/me/payout-destination   { network, numberMasked } | null
//   PUT    /logistics/me/payout-destination   { network, number, password }
//   DELETE /logistics/me/payout-destination   { password }
// Money comes as whole pesewas (GHS 25.50 = 2550) and is only turned into
// cedis for display.

export type MomoNetwork = 'MTN' | 'Telecel' | 'AirtelTigo';
type ServerNetwork = 'MTN' | 'TELECEL' | 'AIRTELTIGO';

const TO_SERVER: Record<MomoNetwork, ServerNetwork> = { MTN: 'MTN', Telecel: 'TELECEL', AirtelTigo: 'AIRTELTIGO' };
const FROM_SERVER: Record<string, MomoNetwork> = { MTN: 'MTN', TELECEL: 'Telecel', AIRTELTIGO: 'AirtelTigo' };

/** Where cash-outs are sent. The server only ever returns the number masked. */
export interface PayoutDestination {
  network: MomoNetwork;
  numberMasked: string;
}

export interface Wallet {
  /** What can be cashed out now. */
  balancePesewas: number;
  /** Cash-outs asked for and not yet sent. */
  pendingPesewas: number;
  paidOutPesewas: number;
  minCashOutPesewas: number;
  cashOutFeePesewas: number;
  destination: PayoutDestination | null;
}

interface Wrapped<T> {
  data: T;
}

interface ServerDestination {
  network: string;
  numberMasked: string;
}

interface ServerLedgerEntry {
  id: string;
  type: 'EARNING' | 'CASH_OUT' | 'PAYOUT';
  amountPesewas: number;
  feePesewas: number;
  status: string;
  note: string | null;
  createdAt: string;
}

const unwrap = <T,>(res: Wrapped<T> | T): T =>
  res && typeof res === 'object' && 'data' in (res as object) ? (res as Wrapped<T>).data : (res as T);

const toCedis = (pesewas: number) => Math.round(pesewas) / 100;

function toDestination(d: ServerDestination | null | undefined): PayoutDestination | null {
  if (!d || !d.numberMasked) return null;
  return { network: FROM_SERVER[d.network] ?? 'MTN', numberMasked: d.numberMasked };
}

export async function fetchWallet(): Promise<Wallet> {
  const w = unwrap(
    await apiFetch<Wrapped<Record<string, unknown>>>('/logistics/me/wallet'),
  ) as Record<string, number> & { payoutDestination?: ServerDestination | null };
  return {
    balancePesewas: w.balancePesewas ?? 0,
    pendingPesewas: w.pendingPesewas ?? 0,
    paidOutPesewas: w.paidOutPesewas ?? 0,
    minCashOutPesewas: w.minCashOutPesewas ?? 0,
    cashOutFeePesewas: w.cashOutFeePesewas ?? 0,
    destination: toDestination(w.payoutDestination),
  };
}

const STATUSES: LedgerStatus[] = ['COMPLETED', 'PENDING', 'PAID', 'FAILED'];

export function toLedgerEntry(e: ServerLedgerEntry): LedgerEntry {
  const status: LedgerStatus = STATUSES.includes(e.status as LedgerStatus) ? (e.status as LedgerStatus) : 'COMPLETED';
  const base = { id: e.id, amount: toCedis(e.amountPesewas), status, createdAt: e.createdAt };

  // What the partner paid a restaurant, paid back: not part of what they earned.
  if (e.type === 'EARNING' && isRestaurantPayback(e.note)) return { ...base, type: 'REIMBURSEMENT', note: 'Restaurant payment paid back' };
  if (e.type === 'EARNING') return { ...base, type: 'EARNING', note: e.note || 'Delivery earning' };
  if (e.type === 'PAYOUT') return { ...base, type: 'WITHDRAWAL', note: 'Paid to you by Fastermall' };
  // A cash-out's note is the masked number it went to, or why it failed.
  const note =
    status === 'FAILED'
      ? `Cash-out failed${e.note ? `: ${e.note}` : ''}`
      : `Cash-out${e.note ? ` to ${e.note}` : ''}`;
  return { ...base, type: 'WITHDRAWAL', note };
}

/** The newest entries: enough for the activity list and the 4-week chart. */
export async function fetchLedger(): Promise<LedgerEntry[]> {
  const res = unwrap(
    await apiFetch<Wrapped<{ entries: ServerLedgerEntry[] }>>('/logistics/me/wallet/ledger?limit=100'),
  );
  return (res?.entries ?? []).map(toLedgerEntry);
}

/**
 * Asks for a cash-out. Send the same key again to retry the same request:
 * the server then answers with the first result instead of paying twice.
 */
export async function requestCashOut(amountPesewas: number, idempotencyKey: string) {
  return unwrap(
    await apiFetch<Wrapped<unknown>>('/logistics/me/cash-out', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({ amountPesewas }),
    }),
  );
}

/** Letters, digits and dashes, as the server's Idempotency-Key rule asks. */
export function newIdempotencyKey(): string {
  const random = () => Math.random().toString(36).slice(2, 10);
  return `cashout-${Date.now().toString(36)}-${random()}${random()}`;
}

export async function fetchPayoutDestination(): Promise<PayoutDestination | null> {
  return toDestination(unwrap(await apiFetch<Wrapped<ServerDestination | null>>('/logistics/me/payout-destination')));
}

/** Needs the partner's password: it decides where their money goes. */
export async function savePayoutDestination(network: MomoNetwork, number: string, password: string) {
  return toDestination(
    unwrap(
      await apiFetch<Wrapped<ServerDestination>>('/logistics/me/payout-destination', {
        method: 'PUT',
        body: JSON.stringify({ network: TO_SERVER[network], number, password }),
      }),
    ),
  );
}

export async function removePayoutDestination(password: string): Promise<void> {
  await apiFetch('/logistics/me/payout-destination', {
    method: 'DELETE',
    body: JSON.stringify({ password }),
  });
}
