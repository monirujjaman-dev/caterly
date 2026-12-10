import { useState } from 'react';
import { newIdempotencyKey } from '../../api/client';
import { useCommand, useNow, useQuery } from '../../api/hooks';
import { setQuery, useRoute } from '../../app/router';
import { useActor } from '../../app/session';
import { addDays, dhakaDate } from '../../lib/time';
import { formatCutoff, formatDate, formatMoney, MEAL_PERIOD_LABEL, parseMoney } from '../../lib/format';
import { Badge, Button, EmptyState, ErrorState, Field, InlineAlert, PageHeader, Skeleton } from '../../ui/primitives';
import { useToast } from '../../ui/toast';
import { fire } from '../../lib/util';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';

/*
 * Menu publication (CMD-022 … CMD-024): the catering team publishes items with price and
 * optional capacity for a slot over one date or a range. Already-published dates are shown,
 * not overwritten; changing a published item goes through "Mark unavailable" (CMD-025, CMD-055).
 */
export function Menus() {
  const actor = useActor();
  const now = useNow();
  const today = dhakaDate(now);
  const { query } = useRoute();
  const slots = useQuery((s) => s.agreementsView(actor), []);
  const all = slots.status === 'success' ? slots.data.flatMap((a) => a.services.flatMap((sv) => sv.slots.map((x) => ({ ...x, account: a.account, service: sv.service })))) : [];
  const slotId = query.get('slot') ?? all[0]?.slot.id ?? '';
  const chosen = all.find((x) => x.slot.id === slotId);
  const from = query.get('from') ?? addDays(today, 1);
  const calendar = useQuery((s) => (slotId ? s.menuCalendar(actor, slotId, from, addDays(from, 13)) : { ok: true as const, value: [] }), [slotId, from]);

  return (
    <div className="page">
      <PageHeader title="Menus" meta="Publish what employees can choose. Prices and capacity apply from publication." />
      <div className="filters">
        <Field label="Meal period">
          {(a) => (
            <NativeSelect {...a} value={slotId} onChange={(e) => { setQuery('slot', e.target.value); }}>
              {all.map((x) => <option key={x.slot.id} value={x.slot.id}>{x.account.name} · {x.location.name} · {MEAL_PERIOD_LABEL[x.slot.mealPeriod]}</option>)}
            </NativeSelect>
          )}
        </Field>
        <Field label="Show two weeks from">
          {(a) => <Input {...a} type="date" value={from} onChange={(e) => { setQuery('from', e.target.value || undefined); }} />}
        </Field>
      </div>
      {slots.status === 'loading' && <Skeleton lines={6} label="Loading" />}
      {calendar.status === 'error' && <ErrorState message={calendar.message} code={calendar.code} onRetry={calendar.retry} />}
      {calendar.status === 'success' && chosen && (
        <PublishForm key={`${slotId}-${from}`} slotId={slotId} days={calendar.data} />
      )}
      {slots.status === 'success' && all.length === 0 && <EmptyState icon="book" title="No services configured" />}
    </div>
  );
}

type Day = { date: string; state: string; closedReason?: string | undefined; cutoffAt: number; publication?: { items: { itemId: string; price: number; capacity: number | null; unavailable?: unknown }[]; publishedBy: string } | undefined };

function PublishForm({ slotId, days }: { slotId: string; days: Day[] }) {
  const actor = useActor();
  const cmd = useCommand();
  const toast = useToast();
  const items = useQuery((s) => ({ ok: true as const, value: s.state.items }), []);
  const lastPublished = [...days].reverse().find((d) => d.publication)?.publication;
  const [picked, setPicked] = useState<string[]>(() => days.filter((d) => d.state === 'NotPublished').map((d) => d.date));
  const [rows, setRows] = useState<Record<string, { on: boolean; price: string; capacity: string }>>(() => {
    const r: Record<string, { on: boolean; price: string; capacity: string }> = {};
    for (const i of lastPublished?.items ?? []) r[i.itemId] = { on: true, price: (i.price / 100).toFixed(0), capacity: i.capacity === null ? '' : String(i.capacity) };
    return r;
  });
  const [key, setKey] = useState(newIdempotencyKey);
  const nameOf = (id: string) => (items.status === 'success' ? items.data.find((i) => i.id === id)?.name : id);
  const selectedItems = Object.entries(rows).filter(([, v]) => v.on);
  const submit = async () => {
    const payload = selectedItems.map(([itemId, v]) => ({ itemId, price: parseMoney(v.price) ?? -1, capacity: v.capacity.trim() === '' ? null : Number(v.capacity) }));
    const r = await cmd.run((s) => s.publishMenu(actor, { slotId, dates: picked, items: payload, idempotencyKey: key }));
    setKey(newIdempotencyKey());
    if (r.ok) {
      toast(`Published on ${String(r.value.published.length)} dates${r.value.skipped.length ? `; ${String(r.value.skipped.length)} skipped` : ''}.`);
      setPicked([]);
    }
  };

  return (
    <div className="two-col two-col--wide-left">
      <section className="panel" aria-labelledby="dates-title">
        <h2 id="dates-title" className="subsection__title">Dates</h2>
        <ul className="date-list" role="list">
          {days.map((d) => {
            const open = d.state === 'NotPublished';
            return (
              <li key={d.date} className="date-list__row" data-state={d.state}>
                {open ? (
                  <label className="check">
                    <input type="checkbox" checked={picked.includes(d.date)} onChange={(e) => { setPicked(e.target.checked ? [...picked, d.date] : picked.filter((x) => x !== d.date)); }} />
                    <span className="num t-strong">{formatDate(d.date)}</span>
                  </label>
                ) : <span className="num t-strong date-list__date">{formatDate(d.date)}</span>}
                <span className="date-list__meta">
                  {d.state === 'NoService' && <Badge tone="neutral" icon="calendarX">{d.closedReason}</Badge>}
                  {d.state === 'NotPublished' && <span className="t-sub num">Cutoff {formatCutoff(d.cutoffAt)}</span>}
                  {d.publication && (
                    <>
                      <Badge tone="success" icon="check">Published</Badge>
                      <span className="t-sub">{d.publication.items.length} items · {d.state === 'Finalized' ? 'finalized' : d.state === 'Locked' ? 'locked' : 'open'}</span>
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="panel" aria-labelledby="items-title">
        <h2 id="items-title" className="subsection__title">Items, prices and capacity</h2>
        <p className="muted">Leave capacity empty for no limit. When capacity is reached, employees see "Sold out" and cannot over-select.</p>
        {items.status === 'success' && (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th scope="col">Item</th><th scope="col" className="t-num">Price (BDT)</th><th scope="col" className="t-num">Capacity</th></tr></thead>
              <tbody>
                {items.data.map((i) => {
                  const r = rows[i.id] ?? { on: false, price: '', capacity: '' };
                  const set = (patch: Partial<typeof r>) => { setRows({ ...rows, [i.id]: { ...r, ...patch } }); };
                  return (
                    <tr key={i.id} data-off={!r.on || undefined}>
                      <th scope="row"><label className="check"><input type="checkbox" checked={r.on} onChange={(e) => { set({ on: e.target.checked }); }} /><span className="t-strong">{i.name}</span></label></th>
                      <td className="t-num"><Input aria-label={`Price of ${i.name}`} className="w-24 text-right num" inputMode="decimal" disabled={!r.on} value={r.price} onChange={(e) => { set({ price: e.target.value }); }} /></td>
                      <td className="t-num"><Input aria-label={`Capacity of ${i.name}`} className="w-24 text-right num" inputMode="numeric" disabled={!r.on} value={r.capacity} placeholder="No limit" onChange={(e) => { set({ capacity: e.target.value.replace(/\D/g, '') }); }} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {cmd.error && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
        <div className="action-bar">
          <p className="action-bar__hint">
            {picked.length ? <>{selectedItems.length} items on <span className="num">{picked.length}</span> dates{selectedItems[0] && <>, from {nameOf(selectedItems[0][0])} at {formatMoney(parseMoney(selectedItems[0][1].price) ?? 0)}</>}.</> : 'Choose unpublished dates on the left.'}
          </p>
          <Button variant="primary" pending={cmd.pending} disabled={!picked.length || !selectedItems.length} onClick={fire(submit)}>Publish menu</Button>
        </div>
      </section>
    </div>
  );
}
