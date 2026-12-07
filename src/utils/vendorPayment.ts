/**
 * Food jobs: the rider pays the restaurant for the order out of their own
 * money. The app tells the server (status PAY_VENDOR), which records the food
 * total and pays it back into the rider's balance: automatically once the
 * customer's code confirms delivery, or after an admin's check if the
 * delivery fails.
 */

type Amount = number | string | null | undefined;

interface DeliveryLike {
  status: string;
  vendorPaidAmount?: Amount;
  vendorReimbursedAt?: string | null;
  order?: { type?: string; totalAmount?: Amount; deliveryFee?: Amount } | null;
}

export interface VendorPayment {
  /** What to pay the restaurant, or what the rider paid. */
  amount: number;
  /** The server has recorded the payment (it will be paid back). */
  recorded: boolean;
  reimbursed: boolean;
}

const num = (v: Amount): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Null when the job isn't a food order, or the totals aren't sent. */
export function vendorPaymentInfo(d: DeliveryLike): VendorPayment | null {
  if (d.order?.type !== 'FOOD') return null;
  const recordedAmount = num(d.vendorPaidAmount);
  const total = num(d.order.totalAmount);
  // The server's own formula: the food total without the delivery fee.
  const amount = recordedAmount ?? (total == null ? null : Math.round((total - (num(d.order.deliveryFee) ?? 0)) * 100) / 100);
  if (amount == null || amount <= 0) return null;
  return {
    amount,
    recorded: recordedAmount != null || d.status === 'PAY_VENDOR',
    reimbursed: !!d.vendorReimbursedAt,
  };
}

// The server writes pay-backs as earnings with this note.
const PAYBACK_NOTE = 'Restaurant paid for delivery';

/** A wallet entry that pays back what the rider paid a restaurant. */
export function isRestaurantPayback(note: string | null | undefined): boolean {
  return !!note && note.startsWith(PAYBACK_NOTE);
}
