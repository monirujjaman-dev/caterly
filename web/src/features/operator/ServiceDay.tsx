import { useState } from 'react';
import type { PeriodSummary } from '../../api/types';
import { newIdempotencyKey } from '../../api/client';
import { useCommand, useNow, useQuery } from '../../api/hooks';
import { navigate, setQuery, useRoute } from '../../app/router';
import { useActor } from '../../app/session';
import { addDays, dhakaDate } from '../../lib/time';
import {
  formatCount, formatCutoff, formatDateTime, formatLongDate, formatMoney, formatRemaining, formatWindow, MEAL_PERIOD_LABEL,
} from '../../lib/format';
import { Icon } from '../../ui/Icon';
import { AttentionDot, Badge, Button, Dialog, EmptyState, ErrorState, Field, InlineAlert, PageHeader, Skeleton } from '../../ui/primitives';
import { useToast } from '../../ui/toast';
import { OriginBadge, PeriodStateBadge } from '../../ui/status';
import { POLICY_LABEL } from '../../ui/labels';
import { QuantityLadder } from '../../ui/QuantityLadder';
import { ladderNotes, nextLadderStep } from '../../ui/ladder';
import { cutoffLabel, periodTitle } from './period';
import { fire } from '../../lib/util';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';

export function DateStepper({ date, today, onChange }: { date: string; today: string; onChange: (d: string) => void }) {
  return (
    <div className="date-stepper" role="group" aria-label="Service date">
      <Button size="sm" icon="chevronLeft" onClick={() => { onChange(addDays(date, -1)); }} aria-label="Previous day">
        <span className="visually-hidden">Previous day</span>
      </Button>
      <span className="date-stepper__label">{formatLongDate(date)}</span>
      <Button size="sm" icon="chevronRight" onClick={() => { onChange(addDays(date, 1)); }} aria-label="Next day">
        <span className="visually-hidden">Next day</span>
      </Button>
      {date !== today && <Button size="sm" variant="tertiary" onClick={() => { onChange(today); }}>Today</Button>}
    </div>
  );
}

function needsAttention(p: PeriodSummary) {
  return p.state === 'Locked' || p.discrepancyCount > 0;
}

function pickDefault(rows: PeriodSummary[], now: number) {
  return (
    rows.find((r) => r.state === 'Locked') ??
    rows.find((r) => r.state === 'Open' && r.cutoffAt > now) ??
    rows.find((r) => r.state !== 'NoService') ??
    rows[0]
  );
}

export function ServiceDay() {
  const actor = useActor();
  const now = useNow();
  const today = dhakaDate(now);
  const { query } = useRoute();
  const date = query.get('date') ?? today;
  const list = useQuery((s) => s.periodSummaries(actor, date), [actor.userId, date]);

  const rows = list.status === 'success' ? list.data : [];
  const active = rows.find((r) => r.slot.id === query.get('slot')) ?? (list.status === 'success' ? pickDefault(rows, now) : undefined);
  const hasExplicit = !!query.get('slot');

  return (
    <div className="page">
      <PageHeader
        title="Service day"
        meta={<>All times Asia/Dhaka. Meal periods are listed in cutoff order.</>}
        actions={<DateStepper date={date} today={today} onChange={(d) => { navigate('/ops', { date: d === today ? undefined : d }); }} />}
      />
      <div className="master-detail" data-has-selection={hasExplicit || undefined}>
        <section className="master" aria-label="Meal periods">
          {list.status === 'loading' && <Skeleton lines={6} label="Loading meal periods" />}
          {list.status === 'error' && <ErrorState message={list.message} code={list.code} onRetry={list.retry} />}
          {list.status === 'success' && rows.length === 0 && (
            <EmptyState icon="calendarX" title="No services on this date">Choose another date.</EmptyState>
          )}
          {list.status === 'success' && rows.length > 0 && (
            <ul className="period-list" role="list">
              {rows.map((p) => {
                const selected = active?.slot.id === p.slot.id;
                return (
                  <li key={p.slot.id}>
                    <button
                      type="button"
                      className="period-row"
                      aria-current={selected ? 'true' : undefined}
                      onClick={() => { setQuery('slot', p.slot.id); }}
                    >
                      <span className="period-row__top">
                        <span className="period-row__title">{periodTitle(p)}</span>
                        {needsAttention(p) && <AttentionDot />}
                      </span>
                      <span className="period-row__account">{p.account.name}</span>
                      <span className="period-row__meta">
                        {p.state === 'NoService' ? (
                          <span>{p.closedReason}</span>
                        ) : (
                          <>
                            <span className="num">Cutoff {cutoffLabel(p)}</span>
                            <span className="num">
                              {p.state === 'Finalized' ? `${formatCount(p.ladder.finalized ?? 0)} finalized` : `${formatCount(p.selectedCount)} of ${formatCount(p.eligibleCount)} selected`}
                            </span>
                            {p.discrepancyCount > 0 && (
                              <span className="attention-text"><Icon name="alert" size={14} />{p.discrepancyCount === 1 ? '1 discrepancy' : `${String(p.discrepancyCount)} discrepancies`}</span>
                            )}
                          </>
                        )}
                      <span className="period-row__state"><PeriodStateBadge state={p.state} /></span></span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section className="detail" aria-label="Meal period detail">
          {active ? <PeriodDetail key={`${active.slot.id}-${date}`} summary={active} now={now} /> : list.status === 'success' ? null : <Skeleton lines={10} label="Loading detail" />}
        </section>
      </div>
    </div>
  );
}

type Tab = 'overview' | 'selections' | 'unselected';

function PeriodDetail({ summary: p, now }: { summary: PeriodSummary; now: number }) {
  const [tab, setTab] = useState<Tab>('overview');
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const meal = MEAL_PERIOD_LABEL[p.slot.mealPeriod];
  const notes = ladderNotes(p);

  return (
    <article className="period-detail">
      <Button variant="tertiary" size="sm" icon="chevronLeft" className="detail__back self-start lg:hidden" onClick={() => { setQuery('slot', undefined); }}>
        All meal periods
      </Button>
      <header className="period-detail__header">
        <div>
          <h2 className="section-title">{periodTitle(p)}</h2>
          <p className="muted">
            {p.account.name} · {p.service.name} · <span className="nowrap">Served {formatWindow(p.slot.window)}</span>
          </p>
        </div>
        <div className="cutoff-block">
          {p.state === 'NoService' ? (
            <PeriodStateBadge state={p.state} />
          ) : (
            <>
              <p className="cutoff-block__time">
                <Icon name={p.state === 'Open' ? 'clock' : 'lock'} />
                <span>Cutoff <span className="num">{formatCutoff(p.cutoffAt)}</span></span>
              </p>
              <p className="cutoff-block__status">
                {p.state === 'Open' ? <span className="num">{formatRemaining(p.cutoffAt - now)}</span> : <PeriodStateBadge state={p.state} />}
              </p>
            </>
          )}
        </div>
      </header>

      {p.state !== 'NoService' && p.state !== 'NotPublished' && (
        <QuantityLadder ladder={p.ladder} notes={notes} current={nextLadderStep(p)} />
      )}
      {p.state !== 'NoService' && p.state !== 'NotPublished' && (
          <div className="action-bar action-bar--well" role="group" aria-label="Next step">
            {p.state === 'Open' && (
              <p className="action-bar__hint">
                <Icon name="info" />
                Finalization opens at cutoff, <span className="num">{formatCutoff(p.cutoffAt)}</span>. Employees can still change their meal.
              </p>
            )}
            {p.state === 'Locked' && (
              <>
                <p className="action-bar__hint"><AttentionDot />Cutoff has passed. Changes are locked. Review the quantities, then finalize.</p>
                <Button variant="primary" icon="checkCircle" onClick={() => { setFinalizeOpen(true); }}>Finalize {meal.toLowerCase()}</Button>
              </>
            )}
            {p.state === 'Finalized' && p.snapshot && (
              <>
                <p className="action-bar__hint">
                  <Icon name="checkCircle" />
                  Snapshot v{p.snapshot.version}, finalized <span className="num">{formatDateTime(p.snapshot.createdAt)}</span> by {p.snapshot.createdBy}.
                </p>
                <Button icon="plus" onClick={() => { setAdjustOpen(true); }}>Record adjustment</Button>
                <Button variant="tertiary" onClick={() => { navigate('/kitchen', { date: p.serviceDate, slot: p.slot.id }); }}>Open in kitchen</Button>
              </>
            )}
          </div>
      )}

      {p.state === 'NotPublished' && (
        <InlineAlert tone="info" title="The menu for this date is not published" action={<Button size="sm" onClick={() => { navigate('/ops/menus', { slot: p.slot.id }); }}>Publish menu</Button>}>
          Employees cannot select until it is.
        </InlineAlert>
      )}
      {p.state === 'NoService' && <EmptyState icon="calendarX" title="No service">{p.closedReason}</EmptyState>}

      {p.state !== 'NoService' && p.state !== 'NotPublished' && (
        <>
          <div className="tabs" role="tablist" aria-label="Meal period views">
            {([
              ['overview', 'Items', p.items.length],
              ['selections', 'Selected', p.selectedCount],
              ['unselected', 'Not selected', p.notSelectedCount],
            ] as [Tab, string, number][]).map(([k, label, count]) => (
              <button key={k} type="button" role="tab" id={`tab-${k}`} aria-controls={`panel-${k}`} aria-selected={tab === k} className="tab" onClick={() => { setTab(k); }}>
                <span>{label}</span>
                <span className="tab__count num">{formatCount(count)}</span>
              </button>
            ))}
          </div>
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="tabpanel">
            {tab === 'overview' && <ItemsPanel p={p} />}
            {tab === 'selections' && <SelectionsPanel p={p} />}
            {tab === 'unselected' && <UnselectedPanel p={p} />}
          </div>

          <PolicyLine p={p} />

          {p.state === 'Finalized' && <AdjustmentsList p={p} />}
        </>
      )}
      <FinalizeDialog open={finalizeOpen} onClose={() => { setFinalizeOpen(false); }} p={p} />
      <AdjustDialog open={adjustOpen} onClose={() => { setAdjustOpen(false); }} p={p} />
    </article>
  );
}

function itemStatus(i: PeriodSummary['items'][number]) {
  if (i.published.unavailable) return <Badge tone="danger" icon="slash">Unavailable</Badge>;
  if (i.remaining === 0) return <Badge tone="warning" icon="slash">Sold out</Badge>;
  if (i.remaining !== null && i.published.capacity !== null && i.remaining <= Math.max(3, Math.ceil(i.published.capacity * 0.1))) {
    return <Badge tone="warning" icon="alert">{i.remaining} left</Badge>;
  }
  return <Badge tone="neutral" icon="plate">Available</Badge>;
}

function ItemsPanel({ p }: { p: PeriodSummary }) {
  const [unavailable, setUnavailable] = useState<PeriodSummary['items'][number] | null>(null);
  const finalized = p.state === 'Finalized';
  return (
    <>
      <div className="table-wrap">
        <table className="table table--stack">
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col" className="t-num">Price</th>
              <th scope="col" className="t-num">Selected</th>
              <th scope="col" className="t-num">Capacity</th>
              {finalized && <th scope="col" className="t-num">Finalized</th>}
              <th scope="col">Status</th>
              {!finalized && <th scope="col"><span className="visually-hidden">Actions</span></th>}
            </tr>
          </thead>
          <tbody>
            {p.items.map((i) => (
              <tr key={i.item.id}>
                <th scope="row" className="t-strong">{i.item.name}<span className="t-sub">{i.item.tags.join(', ')}</span></th>
                <td className="t-num" data-label="Price">{formatMoney(i.published.price)}</td>
                <td className="t-num" data-label="Selected">{formatCount(i.selected)}</td>
                <td className="t-num" data-label="Capacity">{i.published.capacity === null ? <span className="muted">No limit</span> : formatCount(i.published.capacity)}</td>
                {finalized && (
                  <td className="t-num" data-label="Finalized">
                    {formatCount(i.finalized ?? 0)}
                    {i.adjustment !== 0 && <span className="t-sub">{i.adjustment > 0 ? '+' : ''}{i.adjustment} adjusted</span>}
                  </td>
                )}
                <td data-label="Status">{itemStatus(i)}</td>
                {!finalized && (
                  <td className="t-actions">
                    {!i.published.unavailable && (
                      <Button size="sm" variant="quiet" onClick={() => { setUnavailable(i); }}>Mark unavailable</Button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {unavailable && <UnavailableDialog p={p} item={unavailable} onClose={() => { setUnavailable(null); }} />}
    </>
  );
}

function UnavailableDialog({ p, item, onClose }: { p: PeriodSummary; item: PeriodSummary['items'][number]; onClose: () => void }) {
  const actor = useActor();
  const cmd = useCommand();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [key] = useState(newIdempotencyKey);
  const submit = async () => {
    const r = await cmd.run((s) => s.markItemUnavailable(actor, { slotId: p.slot.id, serviceDate: p.serviceDate, itemId: item.item.id, reason, idempotencyKey: key }));
    if (r.ok) {
      toast(`${item.item.name} marked unavailable. ${String(r.value.affected)} employees notified.`);
      onClose();
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Mark ${item.item.name} unavailable`}
      footer={
        <>
          <Button onClick={onClose}>Keep available</Button>
          <Button variant="danger" pending={cmd.pending} onClick={fire(submit)}>
            {item.selected ? `Cancel ${String(item.selected)} selections` : 'Mark unavailable'}
          </Button>
        </>
      }
    >
      <p>
        {item.selected
          ? `${String(item.selected)} employees selected this item. Their selections will be cancelled and each of them gets a notice to choose another meal before cutoff (CMD-055).`
          : 'No one has selected this item yet. It will stop showing on the meal calendar.'}
      </p>
      {cmd.error && cmd.error.field !== 'reason' && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
      <Field label="Reason" hint="Shown to affected employees." error={cmd.error?.field === 'reason' ? cmd.error.message : undefined}>
        {(a) => <Input {...a} value={reason} onChange={(e) => { setReason(e.target.value); }} placeholder="For example: fish delivery did not arrive" />}
      </Field>
    </Dialog>
  );
}

function SelectionsPanel({ p }: { p: PeriodSummary }) {
  const actor = useActor();
  const q = useQuery((s) => s.periodSelections(actor, p.slot.id, p.serviceDate), [p.slot.id, p.serviceDate]);
  if (q.status === 'loading') return <Skeleton lines={5} label="Loading selections" />;
  if (q.status === 'error') return <ErrorState message={q.message} onRetry={q.retry} code={q.code} />;
  if (q.data.length === 0) return <EmptyState icon="plate" title="No selections yet">Employees see this menu on their calendar until cutoff.</EmptyState>;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Employee</th>
            <th scope="col">Item</th>
            <th scope="col">Origin</th>
            <th scope="col">Recorded</th>
          </tr>
        </thead>
        <tbody>
          {q.data.map((s) => (
            <tr key={s.id}>
              <th scope="row" className="t-strong">{s.employee.name}<span className="t-sub num">{s.employee.code}</span></th>
              <td>{s.itemName}</td>
              <td><OriginBadge origin={s.origin} /></td>
              <td className="num">{formatDateTime(s.at)}<span className="t-sub">{s.actorName}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function UnselectedPanel({ p }: { p: PeriodSummary }) {
  const actor = useActor();
  const q = useQuery((s) => s.unselectedEmployees(actor, p.slot.id, p.serviceDate), [p.slot.id, p.serviceDate]);
  if (q.status === 'loading') return <Skeleton lines={5} label="Loading employees" />;
  if (q.status === 'error') return <ErrorState message={q.message} onRetry={q.retry} code={q.code} />;
  if (q.data.length === 0) return <EmptyState icon="checkCircle" title="Every eligible employee has a meal" />;
  return (
    <ul className="name-grid" role="list">
      {q.data.map((e) => (
        <li key={e.id}><span className="t-strong">{e.name}</span> <span className="t-sub num">{e.code} · {e.departmentName}</span></li>
      ))}
    </ul>
  );
}

function PolicyLine({ p }: { p: PeriodSummary }) {
  const policy = p.rules.noSelectionPolicy;
  const def = p.items.find((i) => i.item.id === p.rules.defaultItemId)?.item.name;
  const text =
    policy === 'NoMeal' ? 'Employees with no selection get no meal.'
    : policy === 'DefaultMeal' ? `Employees with no selection are assigned ${def ?? 'the default meal'} at finalization, while it is available.`
    : 'The corporate admin assigns meals to employees with no selection between cutoff and finalization.';
  return (
    <p className="policy-line">
      <Badge tone="neutral" icon="book">No-selection policy: {POLICY_LABEL[policy]}</Badge>
      <span className="muted">{text}</span>
    </p>
  );
}

function FinalizeDialog({ open, onClose, p }: { open: boolean; onClose: () => void; p: PeriodSummary }) {
  const actor = useActor();
  const cmd = useCommand();
  const toast = useToast();
  const [key, setKey] = useState(newIdempotencyKey);
  const meal = MEAL_PERIOD_LABEL[p.slot.mealPeriod].toLowerCase();
  const policy = p.rules.noSelectionPolicy;
  const def = p.items.find((i) => i.item.id === p.rules.defaultItemId);
  const submit = async () => {
    const r = await cmd.run((s) => s.finalize(actor, { slotId: p.slot.id, serviceDate: p.serviceDate, idempotencyKey: key }));
    if (r.ok) {
      toast(`${periodTitle(p)} finalized: ${String(r.value.lines.length)} meals in snapshot v1.`);
      setKey(newIdempotencyKey());
      onClose();
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Finalize ${meal} for ${p.location.name}?`}
      footer={
        <>
          <Button onClick={onClose}>Not yet</Button>
          <Button variant="primary" pending={cmd.pending} onClick={fire(submit)}>Finalize {meal}</Button>
        </>
      }
    >
      <dl className="dl">
        <div><dt>From selections</dt><dd className="num">{formatCount(p.selectedCount)} meals</dd></div>
        <div>
          <dt>No selection</dt>
          <dd>
            <span className="num">{formatCount(p.notSelectedCount)}</span> employees ·{' '}
            {policy === 'NoMeal' && 'no meal (policy: No meal)'}
            {policy === 'DefaultMeal' && `assigned ${def?.item.name ?? 'the default meal'} automatically`}
            {policy === 'AdministratorAssignment' && 'not assigned by the admin yet'}
          </dd>
        </div>
      </dl>
      {policy === 'AdministratorAssignment' && p.notSelectedCount > 0 && (
        <InlineAlert tone="warning" title={`${String(p.notSelectedCount)} employees still have no meal`}>
          The corporate admin has not assigned them. If you finalize now, they get no meal.
        </InlineAlert>
      )}
      <p className="muted">
        This creates snapshot v1. It is never overwritten: any change after this is an adjustment with a reason.
      </p>
      {cmd.error && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
    </Dialog>
  );
}

function AdjustDialog({ open, onClose, p }: { open: boolean; onClose: () => void; p: PeriodSummary }) {
  const actor = useActor();
  const cmd = useCommand();
  const toast = useToast();
  const [itemId, setItemId] = useState(p.items[0]?.item.id ?? '');
  const [delta, setDelta] = useState('1');
  const [direction, setDirection] = useState<'add' | 'remove'>('add');
  const [reason, setReason] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const item = p.items.find((i) => i.item.id === itemId);
  const n = Number(delta);
  const signed = direction === 'add' ? n : -n;
  const submit = async () => {
    const r = await cmd.run((s) => s.recordAdjustment(actor, { slotId: p.slot.id, serviceDate: p.serviceDate, itemId, delta: signed, reason, idempotencyKey: key }));
    if (r.ok) {
      toast('Adjustment recorded. The snapshot is unchanged.');
      setKey(newIdempotencyKey());
      setReason('');
      onClose();
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Record adjustment"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" pending={cmd.pending} onClick={fire(submit)}>Record adjustment</Button>
        </>
      }
    >
      <p className="muted">Adjustments sit on top of snapshot v{p.snapshot?.version}. They change the quantity the kitchen prepares and the billing basis.</p>
      <Field label="Item">
        {(a) => (
          <NativeSelect {...a} value={itemId} onChange={(e) => { setItemId(e.target.value); }}>
            {p.items.map((i) => <option key={i.item.id} value={i.item.id}>{i.item.name} (finalized {i.finalized ?? 0})</option>)}
          </NativeSelect>
        )}
      </Field>
      <fieldset className="segmented">
        <legend className="field__label">Change</legend>
        <label><input type="radio" name="dir" checked={direction === 'add'} onChange={() => { setDirection('add'); }} /> Add meals</label>
        <label><input type="radio" name="dir" checked={direction === 'remove'} onChange={() => { setDirection('remove'); }} /> Remove meals</label>
      </fieldset>
      <Field label="Quantity" error={cmd.error?.field === 'delta' ? cmd.error.message : undefined} hint={item && Number.isInteger(n) && n > 0 ? `${item.item.name} goes from ${String(item.finalized ?? 0)} to ${String((item.finalized ?? 0) + signed)}.` : undefined}>
        {(a) => <Input {...a} className="max-w-56 num" inputMode="numeric" value={delta} onChange={(e) => { setDelta(e.target.value.replace(/\D/g, '')); }} />}
      </Field>
      <Field label="Reason" error={cmd.error?.field === 'reason' ? cmd.error.message : undefined} hint="Recorded in the audit log with your name.">
        {(a) => <Textarea {...a} rows={2} value={reason} onChange={(e) => { setReason(e.target.value); }} />}
      </Field>
      {cmd.error && !['delta', 'reason'].includes(cmd.error.field ?? '') && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
    </Dialog>
  );
}

function AdjustmentsList({ p }: { p: PeriodSummary }) {
  const adjustments = useQuery((s) => ({ ok: true as const, value: s.state.adjustments.filter((a) => a.slotId === p.slot.id && a.serviceDate === p.serviceDate) }), [p.slot.id, p.serviceDate]);
  if (adjustments.status !== 'success' || adjustments.data.length === 0) return null;
  return (
    <section className="subsection" aria-labelledby="adj-title">
      <h3 id="adj-title" className="subsection__title">Adjustments</h3>
      <ul className="timeline" role="list">
        {adjustments.data.map((a) => (
          <li key={a.id}>
            <span className="num t-strong">{a.delta > 0 ? '+' : ''}{a.delta} {p.items.find((i) => i.item.id === a.itemId)?.item.name}</span>
            <span className="muted">{a.reason}</span>
            <span className="t-sub num">{a.actorName} · {formatDateTime(a.at)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
