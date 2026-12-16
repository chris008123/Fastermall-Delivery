// Customers rate the rider after a food delivery. The rider is shown only the
// average, worked out by the server, and only once there are enough ratings
// that a single score can't be picked out.
//
//   GET /logistics/me/rating     { average, count }, both null until then
import { apiFetch, ApiError } from '@/src/services/api';

export interface MyRating {
  /** 1 to 5, one decimal. */
  average: number;
  count: number;
}

/** Null when there is nothing to show yet. */
export async function fetchMyRating(): Promise<MyRating | null> {
  try {
    const response = await apiFetch<unknown>('/logistics/me/rating');
    const body = (response && typeof response === 'object' && 'data' in response
      ? (response as { data: unknown }).data
      : response) as { average?: unknown; count?: unknown } | null;
    return typeof body?.average === 'number' && typeof body.count === 'number'
      ? { average: body.average, count: body.count }
      : null;
  } catch (error) {
    // A server that doesn't have ratings yet.
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}
