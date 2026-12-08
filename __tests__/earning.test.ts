// A rider is paid a flat amount per delivery that an admin sets. The server
// sends it as `partnerEarning`. The delivery fee is what the customer paid the
// restaurant for delivery: it is not the rider's pay and must never be shown
// as it.
import { earningTotal, partnerEarning } from '@/src/utils/earning';

const order = { type: 'FOOD', totalAmount: '58.00', deliveryFee: '8.00' };

describe('partnerEarning', () => {
  it("is what the server says the job pays, not the order's delivery fee", () => {
    expect(partnerEarning({ partnerEarning: '15.00', order })).toBe(15);
    expect(partnerEarning({ partnerEarning: 12.5, order })).toBe(12.5);
  });

  it('a failed delivery pays nothing', () => {
    expect(partnerEarning({ partnerEarning: '0.00', order })).toBe(0);
  });

  it('is unknown, never the delivery fee, when the server does not send it', () => {
    expect(partnerEarning({ order })).toBeNull();
    expect(partnerEarning({ partnerEarning: null, order })).toBeNull();
    expect(partnerEarning({ partnerEarning: 'abc', order })).toBeNull();
  });
});

describe('earningTotal (history card)', () => {
  it('adds a restaurant payment only once it is paid back', () => {
    expect(earningTotal({ stage: 'COMPLETED', earning: 15, vendorPayoutAmount: 50, vendorReimbursed: true })).toBe(65);
    expect(earningTotal({ stage: 'COMPLETED', earning: 15, vendorPayoutAmount: 50, vendorReimbursed: false })).toBe(15);
  });

  it('a failed job earns nothing for the delivery', () => {
    expect(earningTotal({ stage: 'FAILED', earning: 15 })).toBe(0);
    expect(earningTotal({ stage: 'FAILED', earning: 15, vendorPayoutAmount: 50, vendorReimbursed: true })).toBe(50);
  });

  it('counts an unknown earning as nothing', () => {
    expect(earningTotal({ stage: 'COMPLETED', earning: null })).toBe(0);
  });
});
