export type JobType = 'MARKETPLACE' | 'FOOD' | 'LAUNDRY';

export type PartnerMode = 'WALKING' | 'MOTORCYCLE';

/**
 * The Pickup & Handover pipeline a job moves through once accepted.
 * FOOD jobs pass through PAY_VENDOR (the partner fronting their own
 * money) between heading to pickup and actually collecting the order —
 * every other type skips straight from EN_ROUTE_TO_PICKUP to PICKED_UP.
 */
export type JobStage =
  | 'AVAILABLE'
  | 'ACCEPTED'
  | 'EN_ROUTE_TO_PICKUP'
  | 'PAY_VENDOR'
  | 'PICKED_UP'
  | 'EN_ROUTE_TO_CUSTOMER'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'FAILED';

export interface Coordinate {
  latitude: number;
  longitude: number;
}

export interface JobLocation {
  label: string;
  sub: string;
  coordinate: Coordinate;
}

export type FailureReason =
  | 'CUSTOMER_NOT_ANSWERING'
  | 'WRONG_ADDRESS'
  | 'CUSTOMER_REFUSED'
  | 'VEHICLE_PROBLEM'
  | 'VENDOR_ISSUE'
  | 'OTHER';

export interface Job {
  id: string;
  type: JobType;
  stage: JobStage;
  partnerMode: PartnerMode;
  /** Where the partner was idle when this job was accepted — the first leg
   * of the route shown on the live map, before pickup. */
  startCoordinate: Coordinate;
  pickup: JobLocation;
  dropoff: JobLocation;
  distanceKm: number;
  etaMinutes: number;
  /** What the partner is paid for this delivery (the server's
   * `partnerEarning`), or null if the server didn't say. Not the order's
   * delivery fee, which is what the customer paid. */
  earning: number | null;
  /** FOOD only: what the partner pays the restaurant out of pocket (the food
   * total without the delivery fee). Paid back into their balance once the
   * customer confirms delivery, or after an admin's check if it fails. */
  vendorPayoutAmount?: number;
  /** The server has recorded that the partner paid the restaurant. */
  vendorPaymentRecorded?: boolean;
  /** That payment is back in the partner's balance. */
  vendorReimbursed?: boolean;
  itemsSummary: string;
  customerName: string;
  /** Only when the backend sends it (it doesn't yet). */
  customerPhone?: string;
  /** Mock-only: the code the "customer" will read out at handover. In the
   * real app this comes from the backend; here any 4 digits are accepted
   * so the flow can be demoed end to end. */
  deliveryCode: string;
  createdAt: string;
  /** Set once the job reaches COMPLETED. */
  completedAt?: string;
  /** Set once the job reaches COMPLETED — a mock rating from the customer,
   * since there's no backend yet to actually collect one. */
  rating?: number;
  /** Set once the job reaches FAILED. */
  failureReason?: FailureReason;
  failedAt?: string;
}
