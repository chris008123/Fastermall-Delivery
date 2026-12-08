// M1: since 4 Dec 2026 what a partner is owed is paid to their mobile money
// number before their account is deleted; nothing is given up.
import { deletionMoneyNote } from '@/src/utils/deletionMoney';

const status = (over: Record<string, unknown> = {}) => ({ requested: false, balancePesewas: 4550, forfeitsBalance: false, ...over });
const momo = { network: 'MTN', numberMasked: '024•••4567' };

describe('deletionMoneyNote', () => {
  it('nothing to say when nothing is owed', () => {
    expect(deletionMoneyNote(status({ balancePesewas: 0 }), null)).toBeNull();
  });

  it('owed with a payout number: says where it goes', () => {
    const n = deletionMoneyNote(status(), momo)!;
    expect(n.needsPayoutNumber).toBe(false);
    expect(n.text).toContain('MTN · 024•••4567');
    expect(n.text).not.toMatch(/lose/);
  });

  it('owed without a payout number: asks for one first', () => {
    const n = deletionMoneyNote(status(), null)!;
    expect(n.needsPayoutNumber).toBe(true);
    expect(n.text).toMatch(/add the number first/);
  });

  it('requested and waiting for the cash-out', () => {
    const n = deletionMoneyNote(status({ requested: true, waitingForCashOut: true }), momo, 4550)!;
    expect(n.text).toMatch(/paying you what you're owed first/);
    expect(n.text).toMatch(/once it has been sent/);
  });

  it('requested and nothing waiting', () => {
    expect(deletionMoneyNote(status({ requested: true, balancePesewas: 0 }), momo)).toBeNull();
  });

  it('a request from an older app that gave up the money says so', () => {
    expect(deletionMoneyNote(status({ requested: true, forfeitsBalance: true }), null)!.text).toMatch(/agreed to lose/);
  });
});
