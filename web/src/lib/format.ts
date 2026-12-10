import type { Instant, MealPeriod, Minor, ServiceDate } from '../api/types';

/*
 * Display formatting only. Values come from the server; nothing here decides money or time.
 * Times render in the service timezone (Asia/Dhaka by default, CMD-037).
 */
export const SERVICE_TZ = 'Asia/Dhaka';

const money = new Intl.NumberFormat('en-BD', { style: 'currency', currency: 'BDT', minimumFractionDigits: 2 });
const time = new Intl.DateTimeFormat('en-US', { timeZone: SERVICE_TZ, hour: 'numeric', minute: '2-digit' });
const dayParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
const longDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const instantDay = new Intl.DateTimeFormat('en-GB', { timeZone: SERVICE_TZ, weekday: 'short', day: 'numeric', month: 'short' });
const monthFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' });

export function formatMoney(minor: Minor): string {
  return money.format(minor / 100);
}

function joinDay(fmt: Intl.DateTimeFormat, d: Date) {
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return `${String(p.weekday)} ${String(p.day)} ${String(p.month)}`;
}

export function formatDate(date: ServiceDate): string {
  return joinDay(dayParts, new Date(`${date}T00:00:00Z`));
}

export function formatLongDate(date: ServiceDate): string {
  return longDay.format(new Date(`${date}T00:00:00Z`)).replace(',', '');
}

export function formatMonth(month: string): string {
  return monthFmt.format(new Date(`${month}-01T00:00:00Z`));
}

export function formatTime(at: Instant): string {
  return time.format(new Date(at)).replace(/\u202f/g, ' ');
}

export function formatInstantDay(at: Instant): string {
  return joinDay(instantDay, new Date(at));
}

/** "10:00 AM, Sun 29 Nov" — the Absolute Time Rule. */
export function formatCutoff(at: Instant): string {
  return `${formatTime(at)}, ${formatInstantDay(at)}`;
}

export function formatDateTime(at: Instant): string {
  return `${formatInstantDay(at)}, ${formatTime(at)}`;
}

/** A relative hint that always sits next to an absolute time, never alone. */
export function formatRemaining(ms: number): string {
  if (ms <= 0) return 'Cutoff passed';
  const total = Math.ceil(ms / 60_000);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${String(m)} min left`;
  if (h >= 24) return `${String(Math.floor(h / 24))} d ${String(h % 24)} h left`;
  return m ? `${String(h)} h ${String(m)} min left` : `${String(h)} h left`;
}

/** A configured wall-clock time ("14:00") in the same style as every other time ("2:00 PM"). */
export function formatClock(hhmm: string): string {
  const [hh = 0, mm = 0] = hhmm.split(':').map(Number);
  const h12 = ((hh + 11) % 12) + 1;
  return `${String(h12)}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`;
}

export function formatWindow(w: { from: string; to: string }): string {
  return `${formatClock(w.from)} to ${formatClock(w.to)}`;
}

export const MEAL_PERIOD_LABEL: Record<MealPeriod, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  snacks: 'Snacks',
  dinner: 'Dinner',
};

export function formatCount(n: number): string {
  return new Intl.NumberFormat('en-BD').format(n);
}

/** Parses a BDT amount typed by a person ("1,250.50") into minor units, or null. */
export function parseMoney(input: string): Minor | null {
  const clean = input.replace(/[,\s৳]|BDT/gi, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [whole, frac = ''] = clean.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}
