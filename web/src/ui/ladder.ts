import type { PeriodSummary } from '../api/types';

/* Quantity ladder steps and the words for the gaps between them, from server numbers only. */

export const LADDER_STEPS = [
  { key: 'selected', label: 'Selected' },
  { key: 'finalized', label: 'Finalized' },
  { key: 'planned', label: 'Planned' },
  { key: 'prepared', label: 'Prepared' },
  { key: 'dispatched', label: 'Dispatched' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'billed', label: 'Billed' },
] as const;

export type LadderKey = (typeof LADDER_STEPS)[number]['key'];

export type LadderNotes = Partial<Record<LadderKey, { text: string; tone: 'warning' | 'info' }>>;

/** Words for the gaps between steps, from server numbers only. */
export function ladderNotes(s: PeriodSummary): LadderNotes {
  const n: LadderNotes = {};
  const l = s.ladder;
  if (s.snapshot && l.finalized !== null) {
    const auto = s.snapshot.lines.filter((x) => x.origin === 'Automatic').length;
    const adj = s.items.reduce((a, i) => a + i.adjustment, 0);
    const parts = [`v${String(s.snapshot.version)}`, auto ? `${String(auto)} automatic` : '', adj ? `${adj > 0 ? '+' : ''}${String(adj)} adjusted` : ''].filter(Boolean);
    n.finalized = { text: parts.join(' · '), tone: 'info' };
  }
  if (l.delivered !== null && l.dispatched !== null && l.delivered < l.dispatched) {
    n.delivered = { text: `${String(l.dispatched - l.delivered)} short`, tone: 'warning' };
  }
  if (l.planned !== null && l.finalized !== null && l.planned !== l.finalized) {
    n.planned = { text: `${l.planned - l.finalized > 0 ? '+' : ''}${String(l.planned - l.finalized)} vs finalized`, tone: 'warning' };
  }
  return n;
}

export function nextLadderStep(s: PeriodSummary): LadderKey | undefined {
  if (s.state === 'Open') return 'selected';
  if (s.state === 'Locked') return 'finalized';
  return LADDER_STEPS.find((x) => x.key !== 'billed' && s.ladder[x.key] === null)?.key;
}
