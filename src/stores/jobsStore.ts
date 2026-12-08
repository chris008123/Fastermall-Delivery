import { create } from 'zustand';
import { ApiError, apiFetch } from '@/src/services/api';
import { FAILURE_REASON_TEXT } from '@/src/utils/failureReasons';
import { useLocalStageStore } from '@/src/stores/localStageStore';
import type {
  FailureReason,
  Job,
  JobStage,
  JobType,
  PartnerMode,
} from '@/src/types/job';
import { applyLocalStage, pruneLocalStages } from '@/src/utils/localStages';
import { isAtFoodJobLimit, MAX_ACTIVE_FOOD_JOBS } from '@/src/utils/jobFilters';
import { vendorPaymentInfo } from '@/src/utils/vendorPayment';
import { partnerEarning } from '@/src/utils/earning';

type BackendDeliveryStatus =
  | 'ASSIGNED'
  | 'EN_ROUTE_TO_PICKUP'
  | 'PAY_VENDOR'
  | 'PICKED_UP'
  | 'EN_ROUTE_TO_CUSTOMER'
  | 'DELIVERED'
  | 'FAILED';

interface BackendCustomer {
  fullName?: string;
  /** Not sent yet; used for "Call customer" once the backend includes it. */
  phone?: string | null;
}

interface BackendProduct {
  name?: string;
}

interface BackendMenuItem {
  name?: string;
}

interface BackendOrderItem {
  quantity: number;
  product?: BackendProduct | null;
  menuItem?: BackendMenuItem | null;
}

interface BackendOrder {
  id: string;
  type?: 'MARKETPLACE' | 'FOOD';
  status?: string;
  totalAmount?: number | string;
  deliveryFee?: number | string;
  vendorName?: string | null;
  addressLabel?: string | null;
  customer?: BackendCustomer | null;
  items?: BackendOrderItem[];
  createdAt?: string;
}

interface BackendLaundryItem {
  name?: string;
  quantity?: number;
}

interface BackendLaundryOrder {
  id: string;
  status?: string;
  totalAmount?: number | string;
  servicePackage?: string;
  instructions?: string | null;
  addressLabel?: string | null;
  customer?: BackendCustomer | null;
  items?: BackendLaundryItem[];
  createdAt?: string;
}

interface BackendDelivery {
  id: string;
  partnerId?: string | null;
  status: BackendDeliveryStatus;
  distanceKm?: number | null;
  createdAt: string;
  updatedAt?: string;
  order?: BackendOrder | null;
  laundryOrder?: BackendLaundryOrder | null;
  /** Food: what the partner paid the restaurant, once recorded. */
  vendorPaidAmount?: number | string | null;
  vendorReimbursedAt?: string | null;
  /** What the partner is paid for the delivery itself. */
  partnerEarning?: number | string | null;
}

interface JobsState {
  jobs: Job[];
  isLoading: boolean;
  error: string | null;

  loadJobs: () => Promise<void>;
  acceptJob: (id: string) => Promise<void>;
  advanceStage: (id: string, code?: string) => Promise<void>;
  failJob: (id: string, reason: FailureReason) => Promise<void>;
}

const PIPELINE: Record<JobType, JobStage[]> = {
  MARKETPLACE: [
    'ACCEPTED',
    'EN_ROUTE_TO_PICKUP',
    'PICKED_UP',
    'EN_ROUTE_TO_CUSTOMER',
    'DELIVERED',
    'COMPLETED',
  ],

  LAUNDRY: [
    'ACCEPTED',
    'EN_ROUTE_TO_PICKUP',
    'PICKED_UP',
    'EN_ROUTE_TO_CUSTOMER',
    'DELIVERED',
    'COMPLETED',
  ],

  FOOD: [
    'ACCEPTED',
    'EN_ROUTE_TO_PICKUP',
    'PAY_VENDOR',
    'PICKED_UP',
    'EN_ROUTE_TO_CUSTOMER',
    'DELIVERED',
    'COMPLETED',
  ],
};

export function pipelineFor(type: JobType) {
  return PIPELINE[type];
}

function toNumber(value: number | string | null | undefined): number {
  if (value == null) return 0;

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * The backend's global ResponseInterceptor wraps every body as
 * `{ success: true, data: ... }`. Unwrap single-delivery responses
 * (claim, status update) so they map onto a Job correctly.
 */
function unwrapDelivery(value: unknown): BackendDelivery {
  if (
    typeof value === 'object' &&
    value !== null &&
    'data' in value &&
    typeof (value as { data: unknown }).data === 'object' &&
    (value as { data: unknown }).data !== null
  ) {
    return (value as { data: BackendDelivery }).data;
  }

  return value as BackendDelivery;
}

function normalizeDeliveryList(value: unknown): BackendDelivery[] {
  if (Array.isArray(value)) {
    return value as BackendDelivery[];
  }

  if (typeof value !== 'object' || value === null) {
    return [];
  }

  const response = value as {
    data?: unknown;
    deliveries?: unknown;
  };

  if (Array.isArray(response.data)) {
    return response.data as BackendDelivery[];
  }

  if (Array.isArray(response.deliveries)) {
    return response.deliveries as BackendDelivery[];
  }

  return [];
}

function getJobType(delivery: BackendDelivery): JobType {
  if (delivery.laundryOrder) {
    return 'LAUNDRY';
  }

  if (delivery.order?.type === 'FOOD') {
    return 'FOOD';
  }

  return 'MARKETPLACE';
}

function getCustomerName(delivery: BackendDelivery): string {
  return (
    delivery.order?.customer?.fullName ??
    delivery.laundryOrder?.customer?.fullName ??
    'Customer'
  );
}

function getCustomerPhone(delivery: BackendDelivery): string | undefined {
  const phone = delivery.order?.customer?.phone ?? delivery.laundryOrder?.customer?.phone;
  return phone && /^\+?\d{9,15}$/.test(phone) ? phone : undefined;
}

function getPickupLabel(
  delivery: BackendDelivery,
  type: JobType,
): string {
  if (delivery.order?.vendorName) {
    return delivery.order.vendorName;
  }

  if (type === 'FOOD') {
    return 'Food vendor';
  }

  if (type === 'LAUNDRY') {
    return 'Laundry pickup';
  }

  return 'Marketplace pickup';
}

function getDropoffLabel(delivery: BackendDelivery): string {
  return (
    delivery.order?.addressLabel ??
    delivery.laundryOrder?.addressLabel ??
    'Customer drop-off'
  );
}

function getItemsSummary(delivery: BackendDelivery): string {
  if (delivery.laundryOrder) {
    const items = delivery.laundryOrder.items ?? [];

    if (items.length > 0) {
      return items
        .map((item) => {
          const quantity = item.quantity ?? 1;
          const name = item.name ?? 'Laundry item';

          return `${quantity} × ${name}`;
        })
        .join(', ');
    }

    return delivery.laundryOrder.servicePackage ?? 'Laundry order';
  }

  const items = delivery.order?.items ?? [];

  if (items.length === 0) {
    return 'Order';
  }

  return items
    .map((item) => {
      const quantity = item.quantity ?? 1;

      const name =
        item.menuItem?.name ??
        item.product?.name ??
        'Order item';

      return `${quantity} × ${name}`;
    })
    .join(', ');
}

function mapBackendStatusToStage(
  status: BackendDeliveryStatus,
  available: boolean,
): JobStage {
  if (available && status === 'ASSIGNED') {
    return 'AVAILABLE';
  }

  switch (status) {
    case 'ASSIGNED':
      return 'ACCEPTED';

    case 'EN_ROUTE_TO_PICKUP':
      return 'EN_ROUTE_TO_PICKUP';

    // The partner told the server they paid the restaurant, but hasn't
    // marked the food collected yet.
    case 'PAY_VENDOR':
      return 'PAY_VENDOR';

    case 'PICKED_UP':
      return 'PICKED_UP';

    case 'EN_ROUTE_TO_CUSTOMER':
      return 'EN_ROUTE_TO_CUSTOMER';

    case 'DELIVERED':
      /*
       * The backend only sets DELIVERED after the customer's code is
       * verified, so a backend DELIVERED delivery is already finished.
       */
      return 'COMPLETED';

    case 'FAILED':
      return 'FAILED';

    default:
      return 'ACCEPTED';
  }
}

function mapDeliveryToJob(
  delivery: BackendDelivery,
  mode: PartnerMode,
  available: boolean,
): Job {
  const type = getJobType(delivery);

  const stage = mapBackendStatusToStage(
    delivery.status,
    available,
  );

  const customerName = getCustomerName(delivery);

  const pickupLabel = getPickupLabel(delivery, type);

  const dropoffLabel = getDropoffLabel(delivery);

  const vendorPayment = vendorPaymentInfo(delivery);

  return {
    id: delivery.id,
    type,
    stage,
    partnerMode: mode,

    /*
     * GPS/location is intentionally not part of the current MVP.
     * These values only satisfy the existing Job type.
     * The UI will not display or use them for navigation.
     */
    startCoordinate: {
      latitude: 0,
      longitude: 0,
    },

    pickup: {
      label: pickupLabel,
      sub: 'Pickup',
      coordinate: {
        latitude: 0,
        longitude: 0,
      },
    },

    dropoff: {
      label: dropoffLabel,
      sub: customerName,
      coordinate: {
        latitude: 0,
        longitude: 0,
      },
    },

    distanceKm: toNumber(delivery.distanceKm),

    /*
     * ETA requires routing/location services, which are intentionally
     * excluded from the current MVP.
     */
    etaMinutes: 0,

    earning: partnerEarning(delivery),

    ...(vendorPayment
      ? {
          vendorPayoutAmount: vendorPayment.amount,
          vendorPaymentRecorded: vendorPayment.recorded,
          vendorReimbursed: vendorPayment.reimbursed,
        }
      : {}),

    itemsSummary: getItemsSummary(delivery),

    customerName,
    customerPhone: getCustomerPhone(delivery),

    /*
     * The delivery code is never sent to the partner app. The customer
     * reads it out at handover and the partner types it in; the backend
     * checks it via POST /logistics/deliveries/:id/verify-code.
     */
    deliveryCode: '',

    createdAt:
      delivery.createdAt ??
      delivery.order?.createdAt ??
      delivery.laundryOrder?.createdAt ??
      new Date().toISOString(),
  };
}

function replaceJob(
  jobs: Job[],
  updatedJob: Job,
): Job[] {
  return jobs.map((job) =>
    job.id === updatedJob.id ? updatedJob : job,
  );
}

// The 30s poll, pull-to-refresh and screen focus can all ask for a load at
// once. They share one request instead of racing each other.
let loadJobsInFlight: Promise<void> | null = null;

export const useJobsStore = create<JobsState>((set, get) => ({
  jobs: [],
  isLoading: false,
  error: null,

  loadJobs: () => {
    if (loadJobsInFlight) return loadJobsInFlight;

    const run = (async () => {
    set({
      isLoading: true,
      error: null,
    });

    try {
      const [availableResponse, myResponse] = await Promise.all([
        apiFetch<unknown>('/logistics/deliveries/unassigned'),
        apiFetch<unknown>('/logistics/me/deliveries'),
      ]);

      const availableDeliveries =
        normalizeDeliveryList(availableResponse);

      const myDeliveries =
        normalizeDeliveryList(myResponse);

      /*
       * The partner mode will be used when converting the backend
       * delivery into the existing frontend Job model.
       *
       * We import it lazily here to avoid coupling this store's
       * initialization to another Zustand store.
       */
      const { usePartnerStore } = await import(
        '@/src/stores/partnerStore'
      );

      const mode = usePartnerStore.getState().mode;

      /*
       * Partners only work FOOD deliveries. Marketplace and laundry
       * deliveries are handled by admins, so they are never listed here.
       * The backend enforces the same rule; this keeps the app consistent
       * even if an older backend still returns them.
       */
      const availableJobs = availableDeliveries
        .filter((delivery) => getJobType(delivery) === 'FOOD')
        .map((delivery) =>
          mapDeliveryToJob(
            delivery,
            mode,
            true,
          ),
        );

      const historyJobs = myDeliveries.map((delivery) =>
        mapDeliveryToJob(
          delivery,
          mode,
          false,
        ),
      );

      /*
       * A delivery should only appear once even if the backend
       * responses overlap.
       */
      const jobMap = new Map<string, Job>();

      for (const job of availableJobs) {
        jobMap.set(job.id, job);
      }

      for (const job of historyJobs) {
        jobMap.set(job.id, job);
      }

      /*
       * Two stages exist only in the app (the backend has no matching
       * status): PAY_VENDOR and DELIVERED (code entry). A reload would
       * otherwise throw the partner back a step, so keep the local
       * stage while the backend is still on the step just before it.
       */
      const localStageStore = useLocalStageStore.getState();
      const backendStages = new Map<string, JobStage>();

      for (const [jobId, job] of jobMap) {
        backendStages.set(jobId, job.stage);

        const stage = applyLocalStage(job.stage, localStageStore.stages[jobId]);

        if (stage !== job.stage) {
          jobMap.set(jobId, { ...job, stage });
        }
      }

      // Forget steps for jobs that moved on or are no longer listed. The
      // remembered steps live on the phone, so they survive closing the app.
      const stillTrue = pruneLocalStages(localStageStore.stages, backendStages);

      if (Object.keys(stillTrue).length !== Object.keys(localStageStore.stages).length) {
        localStageStore.replaceAll(stillTrue);
      }

      const nextJobs = Array.from(jobMap.values());
      const currentJobs = get().jobs;

      /*
       * The Jobs tab polls every 30 seconds. When nothing changed, keep
       * the existing array so screens subscribed to it don't re-render
       * (and the new-job check doesn't run) for no reason.
       */
      const unchanged = JSON.stringify(nextJobs) === JSON.stringify(currentJobs);

      set({
        jobs: unchanged ? currentJobs : nextJobs,
        isLoading: false,
        error: null,
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to load deliveries.';

      set({
        isLoading: false,
        error: message,
      });

      throw error;
    }
    })();

    loadJobsInFlight = run.finally(() => {
      loadJobsInFlight = null;
    });

    return loadJobsInFlight;
  },

  acceptJob: async (id) => {
    set({
      error: null,
    });

    try {
      const target = get().jobs.find((item) => item.id === id);

      if (target?.type === 'FOOD' && isAtFoodJobLimit(get().jobs)) {
        throw new Error(
          `You can carry up to ${MAX_ACTIVE_FOOD_JOBS} food orders at once. Finish one before accepting another.`,
        );
      }

      const response = unwrapDelivery(await apiFetch<unknown>(
        `/logistics/deliveries/${id}/claim`,
        {
          method: 'POST',
        },
      ));

      const { usePartnerStore } = await import(
        '@/src/stores/partnerStore'
      );

      const mode = usePartnerStore.getState().mode;

      const job = mapDeliveryToJob(
        response,
        mode,
        false,
      );

      set((state) => ({
        jobs: replaceJob(state.jobs, job),
      }));
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to accept this delivery.';

      // Taken by someone else, or not paid yet: the list is stale, so
      // reload it and the job drops out.
      if (error instanceof ApiError && error.status === 409) {
        void get().loadJobs().catch(() => undefined);
      }

      set({
        error: message,
      });

      throw error;
    }
  },

  advanceStage: async (id, code) => {
    const job = get().jobs.find(
      (item) => item.id === id,
    );

    if (!job) {
      return;
    }

    /*
     * FOOD: "I've arrived at pickup" moves to the pay-the-restaurant step
     * in the app only. The server is told (PAY_VENDOR) once the partner
     * says they've paid, because that is what records the payment.
     */
    if (
      job.type === 'FOOD' &&
      job.stage === 'EN_ROUTE_TO_PICKUP'
    ) {
      useLocalStageStore.getState().setStage(id, 'PAY_VENDOR');

      set((state) => ({
        jobs: state.jobs.map((item) =>
          item.id === id
            ? {
                ...item,
                stage: 'PAY_VENDOR',
              }
            : item,
        ),
      }));

      return;
    }

    /*
     * "Mark as paid": PAY_VENDOR records what the partner paid the
     * restaurant (the server works out the amount), so it is paid back into
     * their balance. Then PICKED_UP. If only the first call got through, a
     * retry sends PICKED_UP alone.
     */
    if (job.stage === 'PAY_VENDOR') {
      try {
        if (job.type === 'FOOD' && !job.vendorPaymentRecorded) {
          await apiFetch<unknown>(`/logistics/deliveries/${id}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status: 'PAY_VENDOR' }),
          });

          set((state) => ({
            jobs: state.jobs.map((item) =>
              item.id === id ? { ...item, vendorPaymentRecorded: true } : item,
            ),
          }));
        }

        const response = unwrapDelivery(await apiFetch<unknown>(
          `/logistics/deliveries/${id}/status`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              status: 'PICKED_UP',
            }),
          },
        ));

        const { usePartnerStore } = await import(
          '@/src/stores/partnerStore'
        );

        const mode = usePartnerStore.getState().mode;

        const updatedJob = mapDeliveryToJob(
          response,
          mode,
          false,
        );

        set((state) => ({
          jobs: replaceJob(state.jobs, updatedJob),
          error: null,
        }));
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Unable to update the delivery.';

        set({
          error: message,
        });

        throw error;
      }

      return;
    }

    let backendStatus: BackendDeliveryStatus | null = null;

    switch (job.stage) {
      case 'ACCEPTED': {
        /*
         * Claiming now moves a delivery straight to EN_ROUTE_TO_PICKUP, and
         * the backend no longer accepts EN_ROUTE_TO_PICKUP from the status
         * endpoint. Only deliveries assigned before that change can still
         * be ASSIGNED with a partner — say so instead of showing a raw 400.
         */
        const message =
          'This delivery was assigned before the latest update and can\'t be moved forward from the app. Please contact Support.';

        set({
          error: message,
        });

        throw new Error(message);
      }

      case 'EN_ROUTE_TO_PICKUP':
        backendStatus = 'PICKED_UP';
        break;

      case 'PICKED_UP':
        backendStatus = 'EN_ROUTE_TO_CUSTOMER';
        break;

      case 'EN_ROUTE_TO_CUSTOMER':
        /*
         * "I've arrived at drop-off". The backend does not accept
         * DELIVERED from the status endpoint (that caused the 400), so
         * no request is made. The partner just moves to the code-entry
         * screen; the backend stays on EN_ROUTE_TO_CUSTOMER.
         */
        useLocalStageStore.getState().setStage(id, 'DELIVERED');

        set((state) => ({
          jobs: state.jobs.map((item) =>
            item.id === id
              ? {
                  ...item,
                  stage: 'DELIVERED',
                }
              : item,
          ),
          error: null,
        }));

        return;

      case 'DELIVERED': {
        /*
         * Handover. The backend marks the delivery and order DELIVERED
         * and credits the partner only after the customer's 6-digit
         * code is verified.
         */
        if (!code || !/^\d{6}$/.test(code)) {
          const message = 'Enter the 6-digit delivery code.';

          set({
            error: message,
          });

          throw new Error(message);
        }

        try {
          await apiFetch<BackendDelivery>(
            `/logistics/deliveries/${id}/verify-code`,
            {
              method: 'POST',
              body: JSON.stringify({
                code,
              }),
            },
          );

          set((state) => ({
            jobs: state.jobs.map((item) =>
              item.id === id
                ? {
                    ...item,
                    stage: 'COMPLETED',
                    completedAt:
                      new Date().toISOString(),
                  }
                : item,
            ),
            error: null,
          }));
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : 'Unable to confirm the delivery.';

          set({
            error: message,
          });

          throw error;
        }

        return;
      }

      default:
        return;
    }

    try {
      const response = unwrapDelivery(await apiFetch<unknown>(
        `/logistics/deliveries/${id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: backendStatus,
          }),
        },
      ));

      const { usePartnerStore } = await import(
        '@/src/stores/partnerStore'
      );

      const mode = usePartnerStore.getState().mode;

      const updatedJob = mapDeliveryToJob(
        response,
        mode,
        false,
      );

      set((state) => ({
        jobs: replaceJob(state.jobs, updatedJob),
        error: null,
      }));
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to update the delivery.';

      set({
        error: message,
      });

      throw error;
    }
  },

  failJob: async (id, reason) => {
    const job = get().jobs.find(
      (item) => item.id === id,
    );

    if (!job) {
      return;
    }

    try {
      await apiFetch<BackendDelivery>(
        `/logistics/deliveries/${id}/status`,
        {
          method: 'PATCH',
          // The reason is stored on the delivery and sent to the admins
          // (servers from Dec 2026; up to 500 characters).
          body: JSON.stringify({
            status: 'FAILED',
            ...(reason ? { reason: FAILURE_REASON_TEXT[reason] ?? String(reason) } : {}),
          }),
        },
      );

      set((state) => ({
        jobs: state.jobs.map((item) =>
          item.id === id
            ? {
                ...item,
                stage: 'FAILED',
                failureReason: reason,
                failedAt: new Date().toISOString(),
              }
            : item,
        ),
        error: null,
      }));
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to mark this delivery as failed.';

      set({
        error: message,
      });

      throw error;
    }
  },
}));

export function selectPartnerRating(jobs: Job[]) {
  const rated = jobs.filter(
    (job) =>
      job.stage === 'COMPLETED' &&
      job.rating != null,
  );

  if (rated.length === 0) {
    return {
      average: 0,
      count: 0,
    };
  }

  const total = rated.reduce(
    (sum, job) => sum + (job.rating ?? 0),
    0,
  );

  return {
    average: total / rated.length,
    count: rated.length,
  };
}
