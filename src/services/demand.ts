import { apiFetch } from '@/src/services/api';

// GET /logistics/demand (servers from Dec 2026): where the food work is.
// Restaurant names and counts only, no customer data. The server caches it
// for a minute, so there is no point asking more often.

export interface BusyVendor {
  vendorId: string;
  name: string;
  location: string | null;
  imageUrl: string | null;
  ordersLastHour: number;
  waitingJobs: number;
}

export interface DemandBoard {
  generatedAt: string;
  openJobs: number;
  ordersLastHour: number;
  busiestVendors: BusyVendor[];
  /** All 24 hours, Ghana time (UTC): average food orders per day. */
  busyHours: { hour: number; averageOrders: number }[];
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Reads the board, tolerating missing fields. Exported for tests. */
export function parseDemand(raw: unknown): DemandBoard {
  const body = (raw && typeof raw === 'object' && 'data' in (raw as object) ? (raw as { data: unknown }).data : raw) as Record<string, unknown> | null;
  const b = body ?? {};
  const vendors = Array.isArray(b.busiestVendors) ? b.busiestVendors : [];
  const hours = Array.isArray(b.busyHours) ? b.busyHours : [];
  return {
    generatedAt: typeof b.generatedAt === 'string' ? b.generatedAt : new Date().toISOString(),
    openJobs: num(b.openJobs),
    ordersLastHour: num(b.ordersLastHour),
    busiestVendors: vendors
      .filter((v): v is Record<string, unknown> => !!v && typeof v === 'object' && typeof (v as { name?: unknown }).name === 'string')
      .map((v) => ({
        vendorId: String(v.vendorId ?? ''),
        name: String(v.name),
        location: typeof v.location === 'string' ? v.location : null,
        imageUrl: typeof v.imageUrl === 'string' ? v.imageUrl : null,
        ordersLastHour: num(v.ordersLastHour),
        waitingJobs: num(v.waitingJobs),
      })),
    busyHours: Array.from({ length: 24 }, (_, hour) => {
      const h = hours.find((x) => x && typeof x === 'object' && (x as { hour?: unknown }).hour === hour) as { averageOrders?: unknown } | undefined;
      return { hour, averageOrders: num(h?.averageOrders) };
    }),
  };
}

export async function getDemand(): Promise<DemandBoard> {
  return parseDemand(await apiFetch<unknown>('/logistics/demand'));
}

/** The busiest stretch of the day, e.g. "12–2 PM", or null with no history. */
export function peakLabel(hours: DemandBoard['busyHours']): string | null {
  const best = hours.reduce((top, h) => (h.averageOrders > top.averageOrders ? h : top), { hour: -1, averageOrders: 0 });
  if (best.hour < 0) return null;
  const fmt = (n: number) => `${n % 12 === 0 ? 12 : n % 12}${n < 12 ? ' AM' : ' PM'}`;
  const start = fmt(best.hour);
  const end = fmt((best.hour + 1) % 24);
  // "7–8 PM" when both are in the same half of the day, else "11 AM–12 PM".
  return start.slice(-2) === end.slice(-2) ? `${start.slice(0, -3)}–${end}` : `${start}–${end}`;
}
