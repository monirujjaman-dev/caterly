import type { PeriodSummary } from '../../api/types';
import { formatCutoff, formatTime, MEAL_PERIOD_LABEL } from '../../lib/format';
import { dhakaDate } from '../../lib/time';

export function periodTitle(p: Pick<PeriodSummary, 'slot' | 'location'>) {
  return `${MEAL_PERIOD_LABEL[p.slot.mealPeriod]} · ${p.location.name}`;
}

/** Time only when cutoff falls on the service date; the day too when it does not (Absolute Time Rule). */
export function cutoffLabel(p: Pick<PeriodSummary, 'cutoffAt' | 'serviceDate'>) {
  return dhakaDate(p.cutoffAt) === p.serviceDate ? formatTime(p.cutoffAt) : formatCutoff(p.cutoffAt);
}
