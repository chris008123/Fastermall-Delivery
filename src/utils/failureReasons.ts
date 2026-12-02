import type { FailureReason } from '@/src/types/job';

/**
 * What the partner picked when a delivery failed, in words. Sent to the
 * server with the FAILED status so admins read the reason, not a code.
 * Same labels as the failed-delivery sheet.
 */
export const FAILURE_REASON_TEXT: Record<FailureReason, string> = {
  CUSTOMER_NOT_ANSWERING: "Customer isn't answering",
  WRONG_ADDRESS: 'Wrong address',
  CUSTOMER_REFUSED: 'Customer refused order',
  VEHICLE_PROBLEM: 'Vehicle problem',
  VENDOR_ISSUE: 'Restaurant/store issue',
  OTHER: 'Other',
};
