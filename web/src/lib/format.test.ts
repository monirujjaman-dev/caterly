import { describe, expect, it } from 'vitest';
import { dhakaInstant } from './time';
import { formatClock, formatCutoff, formatDate, formatMoney, formatRemaining, formatTime } from './format';

describe('formatting in the service timezone', () => {
  it('formats BDT from minor units with two decimals', () => {
    expect(formatMoney(120_00)).toMatch(/120\.00/);
    expect(formatMoney(228_375_00)).toMatch(/2,28,375\.00|228,375\.00/);
  });

  it('formats zero money as an explicit zero, not a dash', () => {
    expect(formatMoney(0)).toMatch(/0\.00/);
  });

  it('shows cutoff as an absolute Asia/Dhaka time with the day', () => {
    expect(formatCutoff(dhakaInstant('2026-11-29', '10:00'))).toBe('10:00 AM, Sun 29 Nov');
  });

  it('shows a previous-evening cutoff on its own day', () => {
    expect(formatCutoff(dhakaInstant('2026-11-28', '20:00'))).toBe('8:00 PM, Sat 28 Nov');
  });

  it('formats a service date without timezone drift', () => {
    expect(formatDate('2026-11-29')).toBe('Sun 29 Nov');
    expect(formatTime(dhakaInstant('2026-11-29', '13:05'))).toBe('1:05 PM');
  });

  it('formats a configured clock time the same way as cutoffs elsewhere', () => {
    expect(formatClock('10:00')).toBe('10:00 AM');
    expect(formatClock('14:00')).toBe('2:00 PM');
    expect(formatClock('00:30')).toBe('12:30 AM');
  });

  it('states remaining time in hours and minutes', () => {
    expect(formatRemaining(42 * 60_000)).toBe('42 min left');
    expect(formatRemaining(130 * 60_000)).toBe('2 h 10 min left');
    expect(formatRemaining(0)).toBe('Cutoff passed');
  });
});
