import { useState } from 'react';
import type { FulfilmentRecord, FulfilmentStage, PeriodSummary } from '../../api/types';
import { newIdempotencyKey } from '../../api/client';
import { useCommand, useNow, useQuery } from '../../api/hooks';
import { navigate, setQuery, useRoute } from '../../app/router';
import { useActor } from '../../app/session';
import { dhakaDate } from '../../lib/time';
import { formatCount, formatCutoff, formatDateTime, formatWindow } from '../../lib/format';
import { Icon } from '../../ui/Icon';
import { AttentionDot, Badge, Button, EmptyState, ErrorState, Field, InlineAlert, PageHeader, Skeleton } from '../../ui/primitives';
import { useToast } from '../../ui/toast';
import { PeriodStateBadge } from '../../ui/status';
import { QuantityLadder } from '../../ui/QuantityLadder';
import { ladderNotes, nextLadderStep } from '../../ui/ladder';
import { DateStepper } from '../operator/ServiceDay';
import { periodTitle } from '../operator/period';
import { fire, must } from '../../lib/util';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';

const STAGES: { key: FulfilmentStage; label: string; verb: string }[] = [
  { key: 'planned', label: 'Planned', verb: 'Record planned' },
  { key: 'prepared', label: 'Prepared', verb: 'Record prepared' },
  { key: 'dispatched', label: 'Dispatched', verb: 'Record dispatched' },
  { key: 'delivered', label: 'Delivered', verb: 'Record delivered' },
];

export function Production() {
  const actor = useActor();
  const now = useNow();
  const today = dhakaDate(now);
  const { query } = useRoute();
  const date = query.get('date') ?? today;
  const list = useQuery((s) => s.periodSummaries(actor, date), [actor.userId, date]);
  const rows = (list.status === 'success' ? list.data : []).filter((p) => p.state !== 'NoService' && p.state !== 'NotPublished').sort((a, b) => a.slot.window.from.localeCompare(b.slot.window.from));
  const active = rows.find((r) => r.slot.id === query.get('slot')) ?? rows.find((r) => r.state === 'Finalized' && r.ladder.delivered === null) ?? rows[0];

  return (
    <div className="page">
      <PageHeader
        title="Kitchen and dispatch"
        meta="Production works from finalized quantities only. Meal periods are listed by service time."
        actions={<DateStepper date={date} today={today} onChange={(d) => { navigate('/kitchen', { date: d === today ? undefined : d }); }} />}
      />
      <div className="master-detail" data-has-selection={query.get('slot') ? true : undefined}>
        <section className="master" aria-label="Meal periods">
          {list.status === 'loading' && <Skeleton lines={6} label="Loading" />}
          {list.status === 'error' && <ErrorState message={list.message} code={list.code} onRetry={list.retry} />}
          {list.status === 'success' && rows.length === 0 && <EmptyState icon="pot" title="Nothing to cook on this date" />}
          <ul className="period-list" role="list">
            {rows.map((p) => {
              const next = nextLadderStep(p);
              return (
                <li key={p.slot.id}>
                  <button type="button" className="period-row" aria-current={active?.slot.id === p.slot.id ? 'true' : undefined} onClick={() => { setQuery('slot', p.slot.id); }}>
                    <span className="period-row__top">
                      <span className="period-row__title">{periodTitle(p)}</span>
                      {p.discrepancyCount > 0 && <AttentionDot />}
                    </span>
                    <span className="period-row__account">{p.account.name}</span>
                    <span className="period-row__meta">
                      <span className="num">Serve {formatWindow(p.slot.window).split(' to ')[0]}</span>
                      <span className="num">{p.state === 'Finalized' ? `${formatCount(p.ladder.finalized ?? 0)} finalized` : 'Not finalized'}</span>
                      {p.discrepancyCount > 0 && (
                        <span className="attention-text"><Icon name="alert" size={14} />{p.discrepancyCount === 1 ? '1 discrepancy' : `${String(p.discrepancyCount)} discrepancies`}</span>
                      )}
                    <span className="period-row__state">{p.state === 'Finalized' ? (
                        p.ladder.delivered !== null ? <Badge tone="success" icon="checkCircle">Delivered</Badge> : <Badge tone="info" icon="pot">Next: {next}</Badge>
                      ) : <PeriodStateBadge state={p.state} />}</span></span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
        <section className="detail" aria-label="Production detail">
          {active && <ProductionDetail key={`${active.slot.id}-${date}`} p={active} />}
        </section>
      </div>
    </div>
  );
}

function ProductionDetail({ p }: { p: PeriodSummary }) {
  const actor = useActor();
  const ful = useQuery((s) => s.fulfilment(actor, p.slot.id, p.serviceDate), [p.slot.id, p.serviceDate]);
  const record: FulfilmentRecord | undefined = ful.status === 'success' ? ful.data : undefined;
  const nextStage = STAGES.find((s) => record?.recordedAt[s.key] === undefined);

  return (
    <article className="period-detail">
      <Button variant="tertiary" size="sm" icon="chevronLeft" className="detail__back self-start lg:hidden" onClick={() => { setQuery('slot', undefined); }}>All meal periods</Button>
      <header className="period-detail__header">
        <div>
          <h2 className="section-title">{periodTitle(p)}</h2>
          <p className="muted">{p.account.name} · {p.location.address} · Serve {formatWindow(p.slot.window)}</p>
        </div>
      </header>

      {p.state !== 'Finalized' ? (
        <InlineAlert tone="info" title="Not finalized yet">
          Cutoff is <span className="num">{formatCutoff(p.cutoffAt)}</span>. The catering team finalizes after cutoff; production quantities appear here then.
          {' '}{p.state === 'Open' ? `${formatCount(p.selectedCount)} selected so far. This number still changes and is not a production quantity.` : ''}
        </InlineAlert>
      ) : (
        <>
          <QuantityLadder ladder={p.ladder} notes={ladderNotes(p)} current={nextLadderStep(p)} compact />
          {ful.status === 'loading' && <Skeleton lines={5} label="Loading quantities" />}
          {ful.status === 'success' && <StageTable key={nextStage?.key ?? 'done'} p={p} record={record} nextStage={nextStage?.key} />}
          {record?.recordedAt.dispatched !== undefined && <Discrepancies p={p} record={record} />}
        </>
      )}
    </article>
  );
}

function StageTable({ p, record, nextStage }: { p: PeriodSummary; record?: FulfilmentRecord | undefined; nextStage?: FulfilmentStage | undefined }) {
  const actor = useActor();
  const cmd = useCommand();
  const toast = useToast();
  const prevOf = (stage: FulfilmentStage) => {
    const i = STAGES.findIndex((s) => s.key === stage);
    return i <= 0 ? undefined : STAGES[i - 1]?.key;
  };
  const initial = () => Object.fromEntries(p.items.map((i) => {
    const prev = nextStage ? prevOf(nextStage) : undefined;
    const base = prev ? record?.quantities[i.item.id]?.[prev] ?? 0 : i.finalized ?? 0;
    return [i.item.id, String(base)];
  }));
  const [draft, setDraft] = useState<Record<string, string>>(initial);
  const [key, setKey] = useState(newIdempotencyKey);
  const stage = STAGES.find((s) => s.key === nextStage);
  const submit = async () => {
    if (!nextStage) return;
    const quantities = Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, Number(v)]));
    const r = await cmd.run((s) => s.recordFulfilment(actor, { slotId: p.slot.id, serviceDate: p.serviceDate, stage: nextStage, quantities, idempotencyKey: key }));
    setKey(newIdempotencyKey());
    if (r.ok) toast(`${String(stage?.label)} quantities recorded for ${periodTitle(p)}.`);
  };
  const totals = (k: FulfilmentStage) => (record?.recordedAt[k] === undefined ? null : p.items.reduce((a, i) => a + (record.quantities[i.item.id]?.[k] ?? 0), 0));

  return (
    <section aria-labelledby="stage-title" className="subsection">
      <h3 id="stage-title" className="subsection__title">{stage ? `${stage.label} quantities` : 'All stages recorded'}</h3>
      <div className="table-wrap">
        <table className="table table--stack">
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col" className="t-num">Finalized</th>
              {STAGES.map((s) => <th key={s.key} scope="col" className="t-num" data-current={s.key === nextStage || undefined}>{s.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {p.items.map((i) => (
              <tr key={i.item.id}>
                <th scope="row" className="t-strong">{i.item.name}</th>
                <td className="t-num" data-label="Finalized">{formatCount(i.finalized ?? 0)}</td>
                {STAGES.map((s) => {
                  const v = record?.quantities[i.item.id]?.[s.key];
                  if (s.key === nextStage) {
                    return (
                      <td key={s.key} className="t-num" data-current data-label={s.label}>
                        <label className="visually-hidden" htmlFor={`q-${i.item.id}`}>{s.label} {i.item.name}</label>
                        <Input id={`q-${i.item.id}`} className="w-24 text-right num" inputMode="numeric" value={draft[i.item.id] ?? ''} onChange={(e) => { setDraft({ ...draft, [i.item.id]: e.target.value.replace(/\D/g, '') }); }} />
                      </td>
                    );
                  }
                  return <td key={s.key} className="t-num" data-label={s.label}>{v === undefined ? <span className="muted">—</span> : formatCount(v)}</td>;
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className="t-num" data-label="Finalized">{formatCount(p.ladder.finalized ?? 0)}</td>
              {STAGES.map((s) => {
                const t = s.key === nextStage ? Object.values(draft).reduce((a, v) => a + (Number(v) || 0), 0) : totals(s.key);
                return <td key={s.key} className="t-num" data-label={s.label} data-current={s.key === nextStage || undefined}>{t === null ? '—' : formatCount(t)}</td>;
              })}
            </tr>
          </tfoot>
        </table>
      </div>
      {cmd.error && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
      {stage && (
        <div className="action-bar">
          <p className="action-bar__hint"><Icon name="info" />Prefilled from the previous stage. Change any number that differs, then record it.</p>
          <Button variant="primary" icon={stage.key === 'dispatched' || stage.key === 'delivered' ? 'truck' : 'pot'} pending={cmd.pending} onClick={fire(submit)}>{stage.verb}</Button>
        </div>
      )}
      {record && (
        <p className="t-sub">
          {STAGES.filter((s) => record.recordedAt[s.key] !== undefined).map((s) => `${s.label} ${formatDateTime(must(record.recordedAt[s.key]))}`).join(' · ')}
        </p>
      )}
    </section>
  );
}

function Discrepancies({ p, record }: { p: PeriodSummary; record: FulfilmentRecord }) {
  const actor = useActor();
  const cmd = useCommand();
  const [itemId, setItemId] = useState(p.items[0]?.item.id ?? '');
  const [kind, setKind] = useState<'Shortage' | 'Rejected'>('Shortage');
  const [qty, setQty] = useState('1');
  const [note, setNote] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const submit = async () => {
    const r = await cmd.run((s) => s.recordDiscrepancy(actor, { slotId: p.slot.id, serviceDate: p.serviceDate, itemId, kind, quantity: Number(qty), note, idempotencyKey: key }));
    setKey(newIdempotencyKey());
    if (r.ok) { setNote(''); setQty('1'); }
  };
  return (
    <section className="subsection" aria-labelledby="disc-title">
      <h3 id="disc-title" className="subsection__title">Delivery discrepancies</h3>
      {record.discrepancies.length === 0 ? <p className="muted">None recorded.</p> : (
        <ul className="timeline" role="list">
          {record.discrepancies.map((d) => (
            <li key={d.id}>
              <span className="t-strong"><Badge tone={d.kind === 'Rejected' ? 'danger' : 'warning'} icon="alert">{d.kind}</Badge> <span className="num">{d.quantity}</span> × {p.items.find((i) => i.item.id === d.itemId)?.item.name}</span>
              <span className="muted">{d.note}</span>
              <span className="t-sub num">{d.actorName} · {formatDateTime(d.at)}</span>
            </li>
          ))}
        </ul>
      )}
      <details className="disclosure">
        <summary>Record a discrepancy</summary>
        <div className="inline-fields">
          <Field label="Item">{(a) => <NativeSelect {...a} value={itemId} onChange={(e) => { setItemId(e.target.value); }}>{p.items.map((i) => <option key={i.item.id} value={i.item.id}>{i.item.name}</option>)}</NativeSelect>}</Field>
          <Field label="Type">{(a) => <NativeSelect {...a} value={kind} onChange={(e) => { setKind(e.target.value as 'Shortage' | 'Rejected'); }}><option>Shortage</option><option>Rejected</option></NativeSelect>}</Field>
          <Field label="Quantity" error={cmd.error?.field === 'quantity' ? cmd.error.message : undefined}>{(a) => <Input {...a} className="w-24 text-right num" inputMode="numeric" value={qty} onChange={(e) => { setQty(e.target.value.replace(/\D/g, '')); }} />}</Field>
        </div>
        <Field label="What happened" error={cmd.error?.field === 'note' ? cmd.error.message : undefined}>{(a) => <Input {...a} value={note} onChange={(e) => { setNote(e.target.value); }} />}</Field>
        {cmd.error && !cmd.error.field && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
        <Button pending={cmd.pending} onClick={fire(submit)}>Record discrepancy</Button>
      </details>
    </section>
  );
}
