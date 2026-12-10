import { useState } from 'react';
import type { PeriodSummary } from '../api/types';
import { LADDER_STEPS, type LadderKey, type LadderNotes } from './ladder';
import { formatCount } from '../lib/format';
import { Icon } from './Icon';

/*
 * The quantity ladder: selected, finalized, planned, prepared, dispatched, delivered and billed
 * are distinct numbers (CMD-046). A step fills when the server has recorded its quantity.
 * A step whose number differs from the one before it says why, in words.
 */


export function QuantityLadder({
  ladder, notes = {}, current, compact,
}: {
  ladder: PeriodSummary['ladder'];
  notes?: LadderNotes | undefined;
  /** The next step waiting for a number, highlighted as "next". */
  current?: LadderKey | undefined;
  compact?: boolean | undefined;
}) {
  // Only a number that changed while on screen animates; nothing moves on first render.
  const [prev, setPrev] = useState(ladder);
  const [fresh, setFresh] = useState<LadderKey[]>([]);
  if (prev !== ladder) {
    setFresh(LADDER_STEPS.map((s) => s.key).filter((k) => prev[k] !== ladder[k]));
    setPrev(ladder);
  }
  const changed = (k: LadderKey) => fresh.includes(k);
  return (
    <ol className={compact ? 'ladder ladder--compact' : 'ladder'} aria-label="Quantities">
      {LADDER_STEPS.map((step, i) => {
        const value = ladder[step.key];
        const recorded = value !== null;
        const state = recorded ? 'recorded' : step.key === current ? 'next' : 'pending';
        const note = notes[step.key];
        return (
          <li key={step.key} className="ladder__step" data-state={state} data-first={i === 0 || undefined}>
            <span className="ladder__label">{step.label}</span>
            <span className={changed(step.key) && recorded ? 'ladder__value num is-new' : 'ladder__value num'} key={recorded ? `v${String(value)}` : 'none'}>
              {recorded ? formatCount(value) : <span className="ladder__none">—</span>}
            </span>
            <span className="ladder__status">
              {recorded ? (
                note ? (
                  <span className={`ladder__note ladder__note--${note.tone}`}>
                    <Icon name={note.tone === 'warning' ? 'alert' : 'info'} size={14} />
                    {note.text}
                  </span>
                ) : (
                  <span className="ladder__ok"><Icon name="check" size={14} />Recorded</span>
                )
              ) : state === 'next' ? (
                <span className="ladder__next">Next</span>
              ) : (
                <span className="ladder__pending">Not yet</span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
