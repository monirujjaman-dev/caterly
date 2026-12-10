import type { Instant, ServiceDate } from '../api/types';

/*
 * Service-date arithmetic for the mock server. Bangladesh services default to Asia/Dhaka
 * (CMD-037), which is UTC+06:00 with no daylight saving. The real API owns this logic;
 * the UI only formats instants with Intl in the service timezone.
 */
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

function parts(date: ServiceDate): [number, number, number] {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  return [y, m, d];
}

/** The UTC instant of a local Dhaka wall-clock time on a service date. */
export function dhakaInstant(date: ServiceDate, time: string): Instant {
  const [y, m, d] = parts(date);
  const [hh = 0, mm = 0] = time.split(':').map(Number);
  return Date.UTC(y, m - 1, d, hh, mm) - DHAKA_OFFSET_MS;
}

/** The Dhaka business date of an instant. */
export function dhakaDate(at: Instant): ServiceDate {
  return new Date(at + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(date: ServiceDate, days: number): ServiceDate {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Sunday = 0 … Saturday = 6. */
export function dayOfWeek(date: ServiceDate): number {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function datesBetween(from: ServiceDate, to: ServiceDate): ServiceDate[] {
  const out: ServiceDate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Monday-free week helper: the Sunday that starts the week containing `date`. */
export function startOfWeek(date: ServiceDate): ServiceDate {
  return addDays(date, -dayOfWeek(date));
}
