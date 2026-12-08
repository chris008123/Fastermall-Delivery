/**
 * What a rider is paid for a delivery. An admin sets a flat amount per
 * delivery and the server sends it on each job as `partnerEarning`.
 *
 * It is NOT the order's delivery fee: that is what the customer paid, and the
 * two differ. Never fall back to the fee, or the rider is shown one amount
 * and paid another.
 */

type Amount = number | string | null | undefined;

/** Null when the server didn't say, so the screens leave the amount out. */
export function partnerEarning(delivery: { partnerEarning?: Amount; order?: unknown }): number | null {
  const v = delivery.partnerEarning;
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** What a finished job brought the rider: the delivery pay, plus a
 * restaurant payment once it has been paid back. A failed job's delivery
 * isn't paid. */
export function earningTotal(job: {
  stage: string;
  earning: number | null;
  vendorPayoutAmount?: number;
  vendorReimbursed?: boolean;
}): number {
  const delivery = job.stage === 'FAILED' ? 0 : job.earning ?? 0;
  return delivery + (job.vendorReimbursed ? job.vendorPayoutAmount ?? 0 : 0);
}
