import { formatCurrency } from '@/src/utils/money';

/**
 * What the delete-account screen says about money still owed. Since 4 Dec
 * 2026 nothing is given up: asking for deletion turns the whole balance into
 * one last cash-out (no minimum, no fee) to the partner's payout number, and
 * the deletion waits until Fastermall has paid it. Without a payout number
 * the server refuses (NO_PAYOUT_DESTINATION), so one has to be added first.
 */
export interface MoneyNote {
  text: string;
  /** No payout number yet: ask for one before the request can be sent. */
  needsPayoutNumber: boolean;
}

interface StatusLike {
  requested: boolean;
  balancePesewas: number;
  forfeitsBalance?: boolean;
  waitingForCashOut?: boolean;
}

export function deletionMoneyNote(
  status: StatusLike,
  destination: { network: string; numberMasked: string } | null,
  pendingCashOutPesewas = 0,
): MoneyNote | null {
  const owed = formatCurrency(status.balancePesewas / 100);
  if (status.requested) {
    if (status.waitingForCashOut) {
      return {
        text: `We're paying you what you're owed first${pendingCashOutPesewas > 0 ? ` (${formatCurrency(pendingCashOutPesewas / 100)})` : ''}. Your account is deleted once it has been sent, so it may take longer than 48 hours.`,
        needsPayoutNumber: false,
      };
    }
    // A request made with an older app version.
    if (status.forfeitsBalance) {
      return { text: 'You agreed to lose the money you are still owed. Cancel and cash out first if you want to keep it.', needsPayoutNumber: false };
    }
    return null;
  }
  if (status.balancePesewas <= 0) return null;
  if (!destination) {
    return {
      text: `You are still owed ${owed}. We pay it to your mobile money number before deleting your account, so add the number first.`,
      needsPayoutNumber: true,
    };
  }
  return {
    text: `You are still owed ${owed}. We'll send it to ${destination.network} · ${destination.numberMasked} before deleting your account. The deletion waits until it has been sent.`,
    needsPayoutNumber: false,
  };
}
