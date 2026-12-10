import { useState } from 'react';
import type { PeriodSummary } from '../../api/types';
import type { EmployeeRow } from '../../mock/server';
import { newIdempotencyKey } from '../../api/client';
import { useCommand, useNow, useQuery } from '../../api/hooks';
import { navigate, setQuery, useRoute } from '../../app/router';
import { useActor } from '../../app/session';
import { dhakaDate } from '../../lib/time';
import { formatCount, formatCutoff, formatMoney, formatRemaining, formatWindow } from '../../lib/format';
import { Icon } from '../../ui/Icon';
import { AttentionDot, Badge, Button, Dialog, EmptyState, ErrorState, Field, InlineAlert, PageHeader, Skeleton } from '../../ui/primitives';
import { useToast } from '../../ui/toast';
import { OriginBadge, PeriodStateBadge } from '../../ui/status';
import { POLICY_LABEL } from '../../ui/labels';
import { DateStepper } from '../operator/ServiceDay';
import { cutoffLabel, periodTitle } from '../operator/period';
import { fire } from '../../lib/util';
import { Textarea } from '@/components/ui/textarea';

/*
 * Corporate admin (CMD-012, CMD-027, CMD-031, CMD-032): daily completion, employees with no
 * selection, and selections on behalf of employees — only for the admin's own account and
 * locations (CMD-014). After cutoff, a change to an existing selection is an override that
 * needs a reason (CMD-033).
 */
export function AdminToday() {
  const actor = useActor();
  const now = useNow();
  const today = dhakaDate(now);
  const { query } = useRoute();
  const date = query.get('date') ?? today;
  const list = useQuery((s) => s.periodSummaries(actor, date), [actor.userId, date]);
  const rows = list.status === 'success' ? list.data : [];
  const active = rows.find((r) => r.slot.id === query.get('slot')) ?? rows.find((r) => r.state === 'Open' || r.state === 'Locked') ?? rows[0];

  return (
    <div className="page">
      <PageHeader
        title="Meal selections"
        meta={<>Nodi Software Ltd · your locations: Banani HQ, Gulshan Annex</>}
        actions={<DateStepper date={date} today={today} onChange={(d) => { navigate('/admin', { date: d === today ? undefined : d }); }} />}
      />
      {list.status === 'loading' && <Skeleton lines={4} label="Loading meal periods" />}
      {list.status === 'error' && <ErrorState message={list.message} code={list.code} onRetry={list.retry} />}
      {list.status === 'success' && rows.length === 0 && <EmptyState icon="calendarX" title="No meal periods on this date" />}
      {list.status === 'success' && rows.length > 0 && (
        <>
          <ul className="completion" role="list" aria-label="Selection completion">
            {rows.map((p) => {
              const pct = p.eligibleCount ? Math.round((p.selectedCount / p.eligibleCount) * 100) : 0;
              return (
                <li key={p.slot.id}>
                  <button type="button" className="completion__row" aria-current={active?.slot.id === p.slot.id ? 'true' : undefined} onClick={() => { setQuery('slot', p.slot.id); }}>
                    <span className="completion__title">
                      {periodTitle(p)}
                      {p.state === 'Locked' && p.rules.noSelectionPolicy === 'AdministratorAssignment' && p.notSelectedCount > 0 && <AttentionDot />}
                    </span>
                    <span className="completion__meter" aria-hidden="true"><span style={{ transform: `scaleX(${String(pct / 100)})` }} /></span>
                    <span className="completion__count num">{formatCount(p.selectedCount)} of {formatCount(p.eligibleCount)} selected</span>
                    {p.state === 'Locked' && p.rules.noSelectionPolicy === 'AdministratorAssignment' && p.notSelectedCount > 0 && (
                      <span className="attention-text completion__attention"><Icon name="alert" size={14} />{`${String(p.notSelectedCount)} to assign`}</span>
                    )}
                    <span className="completion__meta num">{p.state === 'NoService' ? p.closedReason : `Cutoff ${cutoffLabel(p)}`}</span>
                    <PeriodStateBadge state={p.state} />
                  </button>
                </li>
              );
            })}
          </ul>
          {active && <AdminPeriod key={`${active.slot.id}-${date}`} p={active} now={now} />}
        </>
      )}
    </div>
  );
}

function AdminPeriod({ p, now }: { p: PeriodSummary; now: number }) {
  const actor = useActor();
  const unselected = useQuery((s) => s.unselectedEmployees(actor, p.slot.id, p.serviceDate), [p.slot.id, p.serviceDate]);
  const selections = useQuery((s) => s.periodSelections(actor, p.slot.id, p.serviceDate), [p.slot.id, p.serviceDate]);
  const [target, setTarget] = useState<{ employee: EmployeeRow; currentItemId?: string | undefined } | null>(null);
  const canAct = p.state === 'Open' || p.state === 'Locked';
  const assignWindow = p.state === 'Locked' && p.rules.noSelectionPolicy === 'AdministratorAssignment';

  return (
    <section className="admin-period" aria-labelledby="admin-period-title">
      <header className="period-detail__header">
        <div>
          <h2 id="admin-period-title" className="section-title">{periodTitle(p)}</h2>
          <p className="muted">Served {formatWindow(p.slot.window)} · No-selection policy: {POLICY_LABEL[p.rules.noSelectionPolicy]}</p>
        </div>
        {p.state !== 'NoService' && (
          <div className="cutoff-block">
            <p className="cutoff-block__time"><Icon name={p.state === 'Open' ? 'clock' : 'lock'} /><span>Cutoff <span className="num">{formatCutoff(p.cutoffAt)}</span></span></p>
            <p className="cutoff-block__status">{p.state === 'Open' ? <span className="num">{formatRemaining(p.cutoffAt - now)}</span> : <PeriodStateBadge state={p.state} />}</p>
          </div>
        )}
      </header>

      {assignWindow && p.notSelectedCount > 0 && (
        <InlineAlert tone="warning" title={`Assign meals to ${String(p.notSelectedCount)} employees before the catering team finalizes`}>
          Your service uses the Admin assigns policy. Employees you do not assign get no meal.
        </InlineAlert>
      )}
      {p.state === 'Locked' && !assignWindow && (
        <InlineAlert tone="info" title="Cutoff has passed">Employees can no longer change their meal. You can still change one with a reason; the change is recorded as an override.</InlineAlert>
      )}
      {p.state === 'Finalized' && (
        <InlineAlert tone="info" title={`Finalized: ${formatCount(p.ladder.finalized ?? 0)} meals`}>
          The catering team has finalized this period. Contact them for any change; they record it as an adjustment.
        </InlineAlert>
      )}

      <div className="two-col">
        <section aria-labelledby="ns-title" className="subsection subsection--ruled">
          <h3 id="ns-title" className="subsection__title">No selection <span className="num muted">({p.notSelectedCount})</span></h3>
          {unselected.status === 'loading' && <Skeleton lines={4} label="Loading employees" />}
          {unselected.status === 'error' && <ErrorState message={unselected.message} onRetry={unselected.retry} code={unselected.code} />}
          {unselected.status === 'success' && unselected.data.length === 0 && <EmptyState icon="checkCircle" title="Everyone has chosen" />}
          {unselected.status === 'success' && unselected.data.length > 0 && (
            <ul className="people" role="list">
              {unselected.data.map((e) => (
                <li key={e.id} className="people__row">
                  <span><span className="t-strong">{e.name}</span><span className="t-sub num">{e.code} · {e.departmentName}</span></span>
                  {canAct && <Button size="sm" onClick={() => { setTarget({ employee: e }); }}>{assignWindow ? 'Assign meal' : 'Select meal'}</Button>}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="sel-title" className="subsection subsection--ruled">
          <h3 id="sel-title" className="subsection__title">Selected <span className="num muted">({p.selectedCount})</span></h3>
          {selections.status === 'loading' && <Skeleton lines={4} label="Loading selections" />}
          {selections.status === 'success' && selections.data.length === 0 && <EmptyState icon="plate" title="No selections yet" />}
          {selections.status === 'success' && selections.data.length > 0 && (
            <ul className="people" role="list">
              {selections.data.map((s) => (
                <li key={s.id} className="people__row">
                  <span>
                    <span className="t-strong">{s.employee.name}</span>
                    <span className="t-sub">{s.itemName}</span>
                  </span>
                  <span className="people__end">
                    {s.origin !== 'Employee' && <OriginBadge origin={s.origin} />}
                    {canAct && <Button size="sm" variant="quiet" onClick={() => { setTarget({ employee: s.employee, currentItemId: s.itemId }); }}>Change</Button>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {target && <OnBehalfDialog p={p} target={target} onClose={() => { setTarget(null); }} />}
    </section>
  );
}

function OnBehalfDialog({ p, target, onClose }: { p: PeriodSummary; target: { employee: EmployeeRow; currentItemId?: string | undefined }; onClose: () => void }) {
  const actor = useActor();
  const cmd = useCommand();
  const toast = useToast();
  const [itemId, setItemId] = useState(target.currentItemId ?? p.items.find((i) => !i.published.unavailable && i.remaining !== 0)?.item.id ?? '');
  const [reason, setReason] = useState('');
  const [key] = useState(newIdempotencyKey);
  const override = p.state === 'Locked' && !(p.rules.noSelectionPolicy === 'AdministratorAssignment' && !target.currentItemId);
  const shareQ = useQuery((s) => ({ ok: true as const, value: Object.fromEntries(p.items.map((i) => [i.item.id, s.shareFor(p.agreement.id, i.published.price, p.serviceDate)])) }), [p.slot.id]);

  const submit = async () => {
    const r = await cmd.run((s) => s.selectMeal(actor, { employeeId: target.employee.id, slotId: p.slot.id, serviceDate: p.serviceDate, itemId, reason: override ? reason : undefined, idempotencyKey: key }));
    if (r.ok) {
      toast(`Saved for ${target.employee.name}. They have been notified.`);
      onClose();
    }
  };
  const cancelMeal = async () => {
    const r = await cmd.run((s) => s.cancelSelection(actor, { employeeId: target.employee.id, slotId: p.slot.id, serviceDate: p.serviceDate, reason: override ? reason : undefined, idempotencyKey: `${key}-cancel` }));
    if (r.ok) {
      toast(`Selection cancelled for ${target.employee.name}.`);
      onClose();
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      variant="sheet"
      title={`${target.currentItemId ? 'Change meal' : 'Select meal'} for ${target.employee.name}`}
      footer={
        <>
          {target.currentItemId && <Button variant="tertiary" pending={cmd.pending} onClick={fire(cancelMeal)}>Cancel their selection</Button>}
          <Button onClick={onClose}>Close</Button>
          <Button variant="primary" pending={cmd.pending} onClick={fire(submit)} disabled={!itemId || itemId === target.currentItemId}>Save selection</Button>
        </>
      }
    >
      <p className="muted">{periodTitle(p)} · <span className="num">{target.employee.code}</span>. The employee sees "Selected by admin" on their calendar.</p>
      {override && (
        <InlineAlert tone="warning" title="This is a post-cutoff override">It is recorded with your name, the reason, and the previous and new meal.</InlineAlert>
      )}
      <fieldset className="options">
        <legend className="field__label">Meal</legend>
        {p.items.map((i) => {
          const blocked = !!i.published.unavailable || (i.remaining === 0 && i.item.id !== target.currentItemId);
          const share = shareQ.status === 'success' ? shareQ.data[i.item.id] : undefined;
          return (
            <label key={i.item.id} className="option" data-checked={itemId === i.item.id || undefined} data-blocked={blocked || undefined}>
              <input type="radio" name="behalf" checked={itemId === i.item.id} disabled={blocked} onChange={() => { setItemId(i.item.id); }} />
              <span className="option__body">
                <span className="option__name">{i.item.name}</span>
                <span className="option__meta">
                  {share && <span className="share">Employee pays <span className="num t-strong">{formatMoney(share.employee)}</span><span className="muted"> · Company pays <span className="num">{formatMoney(share.company)}</span></span></span>}
                  {blocked && <Badge tone="warning" icon="slash">{i.published.unavailable ? 'Unavailable' : 'Sold out'}</Badge>}
                </span>
              </span>
              {target.currentItemId === i.item.id && <span className="option__current">Current</span>}
            </label>
          );
        })}
      </fieldset>
      {override && (
        <Field label="Reason for the override" error={cmd.error?.field === 'reason' ? cmd.error.message : undefined}>
          {(a) => <Textarea {...a} rows={2} value={reason} onChange={(e) => { setReason(e.target.value); }} />}
        </Field>
      )}
      {cmd.error && cmd.error.field !== 'reason' && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
    </Dialog>
  );
}
