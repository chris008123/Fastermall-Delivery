export type LedgerEntryType = 'EARNING' | 'REIMBURSEMENT' | 'WITHDRAWAL';

/** COMPLETED for earnings; a cash-out is PENDING until an admin marks it PAID or FAILED. */
export type LedgerStatus = 'COMPLETED' | 'PENDING' | 'PAID' | 'FAILED';

export interface LedgerEntry {
  id: string;
  type: LedgerEntryType;
  amount: number;
  note: string;
  status?: LedgerStatus;
  jobId?: string;
  createdAt: string;
}
