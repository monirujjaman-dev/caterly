import { useState } from 'react';
import type { MealPeriod, ServiceRules, Terms } from '../../api/types';
import { newIdempotencyKey } from '../../api/client';
import { useCommand, useNow, useQuery } from '../../api/hooks';
import { navigate, useRoute } from '../../app/router';
import { useActor } from '../../app/session';
import { addDays, dhakaDate } from '../../lib/time';
import { formatClock, formatDate, formatDateTime, formatMoney, formatWindow, MEAL_PERIOD_LABEL } from '../../lib/format';
import { fire } from '../../lib/util';
import { Icon } from '../../ui/Icon';
import { Link } from '../../ui/Link';
import { Badge, Button, Dialog, EmptyState, ErrorState, Field, InlineAlert, PageHeader, Skeleton } from '../../ui/primitives';
import { useToast } from '../../ui/toast';
import { PAYMENT_MODEL_LABEL, POLICY_LABEL } from '../../ui/labels';
import { AgreementStatusBadge, ServiceStatusBadge, VersionBadge } from './badges';
import { TermsFields } from './terms';
import { emptyTerms, termsPayload, type TermsDraft } from './termsModel';

/*
 * Catering admin: one service agreement. Terms are effective-dated (CMD-009): a change is a new
 * version that starts after today, and every earlier date keeps the terms it had.
 */

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function versionState(list: { effectiveFrom: string }[], i: number, today: string): 'past' | 'current' | 'scheduled' {
  const v = list[i];
  if (!v) return 'past';
  if (v.effectiveFrom > today) return 'scheduled';
  const next = list[i + 1];
  return next && next.effectiveFrom <= today ? 'past' : 'current';
}

function describeTerms(t: Terms) {
  const allowance = t.allowance?.kind === 'fixed' ? `, company allowance ${formatMoney(t.allowance.amount)} per meal` : t.allowance?.kind === 'percent' ? `, company pays ${String(t.allowance.percent)}%` : '';
  return `${PAYMENT_MODEL_LABEL[t.paymentModel]}${allowance}. Billed ${t.billingFrequency.toLowerCase()} on ${t.billingBasis === 'FinalizedQuantity' ? 'finalized' : 'delivered'} quantity.`;
}

export function AgreementDetail() {
  const actor = useActor();
  const now = useNow();
  const today = dhakaDate(now);
  const { query } = useRoute();
  const id = query.get('id') ?? '';
  const q = useQuery((s) => s.agreementDetail(actor, id), [id]);
  const [termsOpen, setTermsOpen] = useState(false);
  const [serviceOpen, setServiceOpen] = useState(false);
  if (q.status === 'loading') return <div className="page"><Skeleton lines={10} label="Loading agreement" /></div>;
  if (q.status === 'error') return <div className="page"><ErrorState message={q.message} code={q.code} onRetry={q.retry} /></div>;
  const { agreement, account, status, termsToday, terms, services } = q.data;
  return (
    <div className="page">
      <Link className="back-link" to="/setup/account" query={{ id: account.id }}><Icon name="chevronLeft" size={16} />{account.name}</Link>
      <PageHeader
        title={`${agreement.reference} · ${agreement.name}`}
        meta={<span className="badge-pair"><AgreementStatusBadge status={status} /><span>Starts {formatDate(agreement.effectiveFrom)} {agreement.effectiveFrom.slice(0, 4)}</span></span>}
        actions={<Button icon="plus" onClick={() => { setServiceOpen(true); }}>Add service</Button>}
      />

      <section className="setup-block" aria-labelledby="terms-title">
        <div className="subsection__head">
          <div>
            <h2 id="terms-title" className="section-title">Commercial terms</h2>
            <p className="muted">In force today: {describeTerms(termsToday)}</p>
          </div>
          <Button variant="primary" onClick={() => { setTermsOpen(true); }}>Change terms</Button>
        </div>
        <ol className="versions" aria-label="Terms history">
          {terms.map((t, i) => {
            const state = versionState(terms, i, today);
            return (
              <li key={t.version} className="versions__item" data-state={state}>
                <div className="versions__head">
                  <span className="t-strong">Version {t.version}</span>
                  <span className="num">from {formatDate(t.effectiveFrom)} {t.effectiveFrom.slice(0, 4)}{terms[i + 1] ? ` to ${formatDate(addDays(terms[i + 1]?.effectiveFrom ?? t.effectiveFrom, -1))} ${addDays(terms[i + 1]?.effectiveFrom ?? t.effectiveFrom, -1).slice(0, 4)}` : ''}</span>
                  <VersionBadge state={state} />
                </div>
                <p>{describeTerms(t)}</p>
                {t.reason && <p className="t-sub">{t.reason} · recorded by {t.recordedBy} · {t.recordedAt ? formatDateTime(t.recordedAt) : ''}</p>}
              </li>
            );
          })}
        </ol>
        <p className="t-sub">Meals keep the shares calculated when they were finalized, and issued invoices are never recalculated (§3.8 rule 5).</p>
      </section>

      <section className="setup-block" aria-labelledby="svc-title">
        <h2 id="svc-title" className="section-title">Services</h2>
        {services.length === 0 ? (
          <EmptyState icon="calendar" title="No services yet" action={<Button variant="primary" icon="plus" onClick={() => { setServiceOpen(true); }}>Add service</Button>}>
            A service sets the location, meal periods, cutoff, service days and no-selection policy.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table table--rows table--stack" aria-label="Services">
              <thead><tr><th scope="col">Service</th><th scope="col">Meal periods today</th><th scope="col">Service days</th><th scope="col">No-selection policy</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {services.map((v) => (
                  <tr key={v.service.id}>
                    <th scope="row"><Link className="row-link" to="/setup/service" query={{ id: v.service.id }}>{v.service.name}</Link><span className="t-sub">{[...new Set(v.slots.map((x) => x.location.name))].join(', ')}</span></th>
                    <td data-label="Meal periods">{v.slots.map((x) => `${MEAL_PERIOD_LABEL[x.slot.mealPeriod]} · cutoff ${formatClock(x.cutoffToday.time)}${x.cutoffToday.dayOffset ? ' the day before' : ''}`).join('; ')}</td>
                    <td data-label="Service days">{v.rulesToday.operatingDays.map((d) => DAYS[d]).join(', ')}</td>
                    <td data-label="Policy">{POLICY_LABEL[v.rulesToday.noSelectionPolicy]}{v.defaultItem && <span className="t-sub">{v.defaultItem.name}</span>}</td>
                    <td data-label="Status">
                      <ServiceStatusBadge status={v.service.status} />
                      {v.service.status === 'Draft' && <span className="t-sub">{v.readiness.filter((r) => !r.ok).length} to configure</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {termsOpen && <ChangeTermsDialog agreementId={agreement.id} current={termsToday} today={today} onClose={() => { setTermsOpen(false); }} />}
      {serviceOpen && <AddServiceDialog agreementId={agreement.id} locations={account.locations} onClose={() => { setServiceOpen(false); }} />}
    </div>
  );
}

function ChangeTermsDialog({ agreementId, current, today, onClose }: { agreementId: string; current: Terms; today: string; onClose: () => void }) {
  const actor = useActor();
  const cmd = useCommand();
  const toast = useToast();
  const [effectiveFrom, setEffectiveFrom] = useState(addDays(today, 1));
  const [reason, setReason] = useState('');
  const [terms, setTerms] = useState<TermsDraft>({
    ...emptyTerms, paymentModel: current.paymentModel, billingFrequency: current.billingFrequency, billingBasis: current.billingBasis,
    allowanceKind: current.allowance?.kind ?? 'fixed',
    allowance: current.allowance?.kind === 'fixed' ? String(current.allowance.amount / 100) : current.allowance?.kind === 'percent' ? String(current.allowance.percent) : '',
  });
  const [key, setKey] = useState(newIdempotencyKey);
  const err = (f: string) => (cmd.error?.field === f ? cmd.error.message : undefined);
  const submit = async () => {
    const r = await cmd.run((s) => s.changeTerms(actor, { agreementId, effectiveFrom, reason, ...termsPayload(terms), idempotencyKey: key }));
    setKey(newIdempotencyKey());
    if (r.ok) { toast(`New terms scheduled from ${formatDate(effectiveFrom)}.`); onClose(); }
  };
  return (
    <Dialog open onClose={onClose} variant="sheet" title="Change terms"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" pending={cmd.pending} onClick={fire(submit)}>Schedule new terms</Button></>}>
      <InlineAlert tone="info" title="Changes apply from a future date">
        Every date before it keeps today's terms, including selections already made. Finalized meals and issued invoices never change.
      </InlineAlert>
      <Field label="In force from" error={err('effectiveFrom')} hint={`The earliest date is ${formatDate(addDays(today, 1))}.`}>
        {(a) => <input {...a} type="date" className="input input--short" value={effectiveFrom} min={addDays(today, 1)} onChange={(e) => { setEffectiveFrom(e.target.value); }} />}
      </Field>
      <TermsFields value={terms} onChange={setTerms} error={err('allowance')} />
      <Field label="Reason" error={err('reason')} hint="Recorded in the audit log, for example the renewal or addendum reference.">
        {(a) => <textarea {...a} className="input" rows={2} value={reason} onChange={(e) => { setReason(e.target.value); }} />}
      </Field>
      {cmd.error && !['effectiveFrom', 'allowance', 'reason'].includes(cmd.error.field ?? '') && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
    </Dialog>
  );
}

const PERIODS: { key: MealPeriod; cutoff: string; dayOffset: number; from: string; to: string }[] = [
  { key: 'breakfast', cutoff: '20:00', dayOffset: -1, from: '07:30', to: '08:30' },
  { key: 'lunch', cutoff: '10:00', dayOffset: 0, from: '13:00', to: '14:00' },
  { key: 'snacks', cutoff: '14:00', dayOffset: 0, from: '16:30', to: '17:00' },
  { key: 'dinner', cutoff: '16:00', dayOffset: 0, from: '19:30', to: '20:30' },
];

function AddServiceDialog({ agreementId, locations, onClose }: { agreementId: string; locations: { id: string; name: string }[]; onClose: () => void }) {
  const actor = useActor();
  const cmd = useCommand();
  const [name, setName] = useState('');
  const [locationId, setLocationId] = useState(locations[0]?.id ?? '');
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [periods, setPeriods] = useState<Record<string, { on: boolean; cutoff: string; dayOffset: number; from: string; to: string }>>(
    () => Object.fromEntries(PERIODS.map((p) => [p.key, { on: p.key === 'lunch', cutoff: p.cutoff, dayOffset: p.dayOffset, from: p.from, to: p.to }])),
  );
  const [key, setKey] = useState(newIdempotencyKey);
  const err = (f: string) => (cmd.error?.field === f ? cmd.error.message : undefined);
  const submit = async () => {
    const chosen = PERIODS.filter((p) => periods[p.key]?.on).map((p) => {
      const v = periods[p.key] ?? { cutoff: p.cutoff, dayOffset: p.dayOffset, from: p.from, to: p.to };
      return { mealPeriod: p.key, cutoff: { dayOffset: v.dayOffset, time: v.cutoff }, window: { from: v.from, to: v.to } };
    });
    const r = await cmd.run((s) => s.createService(actor, { agreementId, name, locationId, operatingDays: days, periods: chosen, idempotencyKey: key }));
    setKey(newIdempotencyKey());
    if (r.ok) navigate('/setup/service', { id: r.value.id });
  };
  if (locations.length === 0) {
    return (
      <Dialog open onClose={onClose} title="Add service" footer={<Button onClick={onClose}>Close</Button>}>
        <EmptyState icon="building" title="Add a location first">A service is delivered to one of the company's locations.</EmptyState>
      </Dialog>
    );
  }
  return (
    <Dialog open onClose={onClose} variant="sheet" title="Add service"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" pending={cmd.pending} onClick={fire(submit)}>Create draft service</Button></>}>
      <p className="muted">The service starts as a draft with the No meal policy (§3.7). Activate it once everything is configured.</p>
      <Field label="Service name" error={err('name')}>{(a) => <input {...a} className="input" value={name} onChange={(e) => { setName(e.target.value); }} placeholder="Head office lunch" />}</Field>
      <Field label="Location" error={err('locationId')}>
        {(a) => <select {...a} className="input" value={locationId} onChange={(e) => { setLocationId(e.target.value); }}>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>}
      </Field>
      <fieldset className="checks">
        <legend className="field__label">Service days</legend>
        {DAYS.map((d, i) => (
          <label key={d} className="check"><input type="checkbox" checked={days.includes(i)} onChange={(e) => { setDays(e.target.checked ? [...days, i] : days.filter((x) => x !== i)); }} />{d}</label>
        ))}
        {err('operatingDays') && <p className="field__error">{err('operatingDays')}</p>}
      </fieldset>
      <fieldset className="period-config">
        <legend className="field__label">Meal periods</legend>
        {PERIODS.map((p) => {
          const v = periods[p.key] ?? { on: false, cutoff: p.cutoff, dayOffset: p.dayOffset, from: p.from, to: p.to };
          const set = (patch: Partial<typeof v>) => { setPeriods({ ...periods, [p.key]: { ...v, ...patch } }); };
          return (
            <div key={p.key} className="period-config__row" data-off={!v.on || undefined}>
              <label className="check"><input type="checkbox" checked={v.on} onChange={(e) => { set({ on: e.target.checked }); }} /><span className="t-strong">{MEAL_PERIOD_LABEL[p.key]}</span></label>
              {v.on && (
                <div className="inline-fields">
                  <Field label="Cutoff">{(a) => <input {...a} type="time" className="input" value={v.cutoff} onChange={(e) => { set({ cutoff: e.target.value }); }} />}</Field>
                  <Field label="Cutoff day">
                    {(a) => <select {...a} className="input" value={v.dayOffset} onChange={(e) => { set({ dayOffset: Number(e.target.value) }); }}><option value={0}>Same day</option><option value={-1}>Day before</option></select>}
                  </Field>
                  <Field label="Serving from">{(a) => <input {...a} type="time" className="input" value={v.from} onChange={(e) => { set({ from: e.target.value }); }} />}</Field>
                  <Field label="Serving to">{(a) => <input {...a} type="time" className="input" value={v.to} onChange={(e) => { set({ to: e.target.value }); }} />}</Field>
                </div>
              )}
            </div>
          );
        })}
        {err('periods') && <p className="field__error"><Icon name="alert" size={16} />{err('periods')}</p>}
      </fieldset>
      {cmd.error && !['name', 'locationId', 'operatingDays', 'periods'].includes(cmd.error.field ?? '') && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
    </Dialog>
  );
}

/* ---------------- service setup ---------------- */

function describeRules(r: ServiceRules, slots: { slot: { id: string; mealPeriod: MealPeriod; cutoff: { dayOffset: number; time: string } } }[], itemName?: string) {
  const cutoffs = slots.map(({ slot }) => {
    const c = r.cutoffs[slot.id] ?? slot.cutoff;
    return `${MEAL_PERIOD_LABEL[slot.mealPeriod]} cutoff ${formatClock(c.time)}${c.dayOffset ? ' the day before' : ''}`;
  });
  const policy = r.noSelectionPolicy === 'DefaultMeal' ? `Default meal (${itemName ?? 'not chosen'})` : POLICY_LABEL[r.noSelectionPolicy];
  return `${r.operatingDays.map((d) => DAYS[d]).join(', ')}. ${cutoffs.join('; ')}. No-selection policy: ${policy}.`;
}

type ServiceDialog = 'rules' | 'closed' | 'suspend' | 'activate' | null;

export function ServiceSetup() {
  const actor = useActor();
  const now = useNow();
  const today = dhakaDate(now);
  const { query } = useRoute();
  const id = query.get('id') ?? '';
  const q = useQuery((s) => s.serviceDetail(actor, id), [id]);
  const [dialog, setDialog] = useState<ServiceDialog>(null);
  if (q.status === 'loading') return <div className="page"><Skeleton lines={10} label="Loading service" /></div>;
  if (q.status === 'error') return <div className="page"><ErrorState message={q.message} code={q.code} onRetry={q.retry} /></div>;
  const { service, rules, slots, readiness, agreement, account, items } = q.data;
  const itemName = (iid?: string) => items.find((i) => i.id === iid)?.name;
  const ready = readiness.every((r) => r.ok);
  const close = () => { setDialog(null); };
  return (
    <div className="page">
      <Link className="back-link" to="/setup/agreement" query={{ id: agreement.id }}><Icon name="chevronLeft" size={16} />{agreement.reference} · {account.name}</Link>
      <PageHeader
        title={service.name}
        meta={<span className="badge-pair"><ServiceStatusBadge status={service.status} />{service.activatedAt && <span>Active since {formatDateTime(service.activatedAt)}</span>}</span>}
        actions={service.status === 'Active' ? (
          <>
            <Button icon="calendarX" onClick={() => { setDialog('closed'); }}>Close a date</Button>
            <Button icon="minusCircle" onClick={() => { setDialog('suspend'); }}>Suspend</Button>
          </>
        ) : undefined}
      />

      {service.status === 'Draft' && (
        <section className="setup-block" aria-labelledby="ready-title">
          <div className="subsection__head">
            <div>
              <h2 id="ready-title" className="section-title">Activation</h2>
              <p className="muted">Employees can select meals only after the service is active (CMD-008).</p>
            </div>
            <Button variant="primary" icon="checkCircle" disabled={!ready} onClick={() => { setDialog('activate'); }}>Activate service</Button>
          </div>
          <ul className="checklist" aria-label="Ready to activate">
            {readiness.map((r) => (
              <li key={r.key} data-ok={r.ok || undefined}>
                <Icon name={r.ok ? 'checkCircle' : 'alert'} />
                <span><span className="t-strong">{r.label}</span><span className="t-sub">{r.detail}</span></span>
                <span className="checklist__state">{r.ok ? 'Done' : 'To do'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="setup-block" aria-labelledby="rules-title">
        <div className="subsection__head">
          <div>
            <h2 id="rules-title" className="section-title">Service rules</h2>
            <p className="muted">Days, cutoffs and the no-selection policy. Changes start on a future date (CMD-009).</p>
          </div>
          <Button variant={service.status === 'Active' ? 'primary' : 'secondary'} onClick={() => { setDialog('rules'); }}>Change rules</Button>
        </div>
        <div className="table-wrap">
          <table className="table table--stack" aria-label="Meal periods">
            <thead><tr><th scope="col">Meal period</th><th scope="col">Location</th><th scope="col">Cutoff today</th><th scope="col">Serving window</th></tr></thead>
            <tbody>
              {slots.map((x) => (
                <tr key={x.slot.id}>
                  <th scope="row" className="t-strong">{MEAL_PERIOD_LABEL[x.slot.mealPeriod]}</th>
                  <td data-label="Location">{x.location.name}</td>
                  <td data-label="Cutoff" className="num">{formatClock(x.cutoffToday.time)}{x.cutoffToday.dayOffset ? ', the day before' : ', same day'}</td>
                  <td data-label="Serving" className="num">{formatWindow(x.slot.window)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ol className="versions" aria-label="Rules history">
          {rules.map((r, i) => {
            const state = versionState(rules, i, today);
            return (
              <li key={r.version} className="versions__item" data-state={state}>
                <div className="versions__head">
                  <span className="t-strong">Version {r.version}</span>
                  <span className="num">from {formatDate(r.effectiveFrom)} {r.effectiveFrom.slice(0, 4)}</span>
                  <VersionBadge state={state} />
                </div>
                <p>{describeRules(r, slots, itemName(r.defaultItemId))}</p>
                {r.reason && <p className="t-sub">{r.reason} · recorded by {r.recordedBy} · {r.recordedAt ? formatDateTime(r.recordedAt) : ''}</p>}
              </li>
            );
          })}
        </ol>
      </section>

      <div className="two-col">
        <section className="subsection subsection--ruled" aria-labelledby="closed-title">
          <h2 id="closed-title" className="subsection__title">Closed dates</h2>
          {service.closedDates.length === 0 ? <p className="muted">No closed dates.</p> : (
            <ul className="timeline" role="list">
              {service.closedDates.map((c) => <li key={c.date}><span className="t-strong num">{formatDate(c.date)} {c.date.slice(0, 4)}</span><span className="muted">{c.reason}</span></li>)}
            </ul>
          )}
        </section>
        <section className="subsection subsection--ruled" aria-labelledby="sus-title">
          <h2 id="sus-title" className="subsection__title">Suspensions</h2>
          {service.suspensions.length === 0 ? <p className="muted">No suspensions.</p> : (
            <ul className="timeline" role="list">
              {service.suspensions.map((x) => (
                <li key={x.id}>
                  <span className="t-strong num">{formatDate(x.from)} to {formatDate(x.to)}</span>
                  <span className="muted">{x.reason}</span>
                  <span className="t-sub num">{x.by} · {formatDateTime(x.at)}</span>
                  {x.to >= today && x.from <= today && <Badge tone="warning" icon="minusCircle">Suspended now</Badge>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {dialog === 'rules' && <ChangeRulesDialog serviceId={service.id} current={rules.find((_, i) => versionState(rules, i, today) === 'current') ?? rules[0]} slots={slots} items={items} today={today} onClose={close} />}
      {dialog === 'closed' && <DatedDialog mode="closed" serviceId={service.id} today={today} onClose={close} />}
      {dialog === 'suspend' && <DatedDialog mode="suspend" serviceId={service.id} today={today} onClose={close} />}
      {dialog === 'activate' && <ActivateDialog serviceId={service.id} name={service.name} onClose={close} />}
    </div>
  );
}

function ChangeRulesDialog({ serviceId, current, slots, items, today, onClose }: {
  serviceId: string; current: ServiceRules | undefined; slots: { slot: { id: string; mealPeriod: MealPeriod; cutoff: { dayOffset: number; time: string } }; cutoffToday: { dayOffset: number; time: string } }[];
  items: { id: string; name: string }[]; today: string; onClose: () => void;
}) {
  const actor = useActor();
  const cmd = useCommand();
  const toast = useToast();
  const [effectiveFrom, setEffectiveFrom] = useState(addDays(today, 1));
  const [days, setDays] = useState<number[]>(current?.operatingDays ?? [0, 1, 2, 3, 4]);
  const [policy, setPolicy] = useState(current?.noSelectionPolicy ?? 'NoMeal');
  const [defaultItemId, setDefaultItemId] = useState(current?.defaultItemId ?? '');
  const [cutoffs, setCutoffs] = useState<Record<string, { dayOffset: number; time: string }>>(() => Object.fromEntries(slots.map((x) => [x.slot.id, x.cutoffToday])));
  const [reason, setReason] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const err = (f: string) => (cmd.error?.field === f ? cmd.error.message : undefined);
  const submit = async () => {
    const r = await cmd.run((s) => s.changeServiceRules(actor, {
      serviceId, effectiveFrom, operatingDays: days, noSelectionPolicy: policy, defaultItemId: policy === 'DefaultMeal' ? defaultItemId || undefined : undefined,
      cutoffs, reason, idempotencyKey: key,
    }));
    setKey(newIdempotencyKey());
    if (r.ok) { toast(`New service rules scheduled from ${formatDate(effectiveFrom)}.`); onClose(); }
  };
  return (
    <Dialog open onClose={onClose} variant="sheet" title="Change service rules"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" pending={cmd.pending} onClick={fire(submit)}>Schedule new rules</Button></>}>
      <InlineAlert tone="info" title="Rules apply from a future date">Dates before it keep their cutoff and policy, so nobody's open meal changes under them.</InlineAlert>
      <Field label="In force from" error={err('effectiveFrom')}>
        {(a) => <input {...a} type="date" className="input input--short" value={effectiveFrom} min={addDays(today, 1)} onChange={(e) => { setEffectiveFrom(e.target.value); }} />}
      </Field>
      <fieldset className="checks">
        <legend className="field__label">Service days</legend>
        {DAYS.map((d, i) => (
          <label key={d} className="check"><input type="checkbox" checked={days.includes(i)} onChange={(e) => { setDays(e.target.checked ? [...days, i] : days.filter((x) => x !== i)); }} />{d}</label>
        ))}
      </fieldset>
      <fieldset className="period-config">
        <legend className="field__label">Cutoff per meal period</legend>
        {slots.map((x) => {
          const c = cutoffs[x.slot.id] ?? x.cutoffToday;
          return (
            <div key={x.slot.id} className="inline-fields">
              <Field label={`${MEAL_PERIOD_LABEL[x.slot.mealPeriod]} cutoff`} error={err(`cutoff-${x.slot.id}`)}>
                {(a) => <input {...a} type="time" className="input" value={c.time} onChange={(e) => { setCutoffs({ ...cutoffs, [x.slot.id]: { ...c, time: e.target.value } }); }} />}
              </Field>
              <Field label="Cutoff day">
                {(a) => <select {...a} className="input" value={c.dayOffset} onChange={(e) => { setCutoffs({ ...cutoffs, [x.slot.id]: { ...c, dayOffset: Number(e.target.value) } }); }}><option value={0}>Same day</option><option value={-1}>Day before</option></select>}
              </Field>
            </div>
          );
        })}
      </fieldset>
      <fieldset className="segmented segmented--stack">
        <legend className="field__label">When an employee does not choose (§3.7)</legend>
        <label><input type="radio" name="policy" checked={policy === 'NoMeal'} onChange={() => { setPolicy('NoMeal'); }} /> No meal (recommended default)</label>
        <label><input type="radio" name="policy" checked={policy === 'DefaultMeal'} onChange={() => { setPolicy('DefaultMeal'); }} /> Default meal, assigned automatically</label>
        <label><input type="radio" name="policy" checked={policy === 'AdministratorAssignment'} onChange={() => { setPolicy('AdministratorAssignment'); }} /> The corporate admin assigns meals after cutoff</label>
      </fieldset>
      {policy === 'DefaultMeal' && (
        <Field label="Default meal" error={err('defaultItemId')}>
          {(a) => <select {...a} className="input" value={defaultItemId} onChange={(e) => { setDefaultItemId(e.target.value); }}><option value="">Choose a meal</option>{items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>}
        </Field>
      )}
      <Field label="Reason" error={err('reason')}>{(a) => <textarea {...a} className="input" rows={2} value={reason} onChange={(e) => { setReason(e.target.value); }} />}</Field>
      {cmd.error && !['effectiveFrom', 'defaultItemId', 'reason'].includes(cmd.error.field ?? '') && !cmd.error.field?.startsWith('cutoff-') && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
    </Dialog>
  );
}

function DatedDialog({ mode, serviceId, today, onClose }: { mode: 'closed' | 'suspend'; serviceId: string; today: string; onClose: () => void }) {
  const actor = useActor();
  const cmd = useCommand();
  const toast = useToast();
  const [from, setFrom] = useState(addDays(today, 1));
  const [to, setTo] = useState(addDays(today, 1));
  const [reason, setReason] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const err = (f: string) => (cmd.error?.field === f ? cmd.error.message : undefined);
  const closed = mode === 'closed';
  const submit = async () => {
    const r = await cmd.run((s) => (closed
      ? s.addClosedDate(actor, { serviceId, date: from, reason, idempotencyKey: key })
      : s.suspendService(actor, { serviceId, from, to, reason, idempotencyKey: key })));
    setKey(newIdempotencyKey());
    if (r.ok) {
      toast(`${closed ? 'Date closed' : 'Service suspended'}. ${String(r.value.cancelled)} selections cancelled and employees notified.`);
      onClose();
    }
  };
  return (
    <Dialog open onClose={onClose} title={closed ? 'Close a date' : 'Suspend service'}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="danger" pending={cmd.pending} onClick={fire(submit)}>{closed ? 'Close date' : 'Suspend service'}</Button></>}>
      <p>{closed ? 'Employees cannot select meals on a closed date (CMD-052).' : 'No meals are served during a suspension (CMD-053).'} Existing selections on {closed ? 'that date' : 'those dates'} are cancelled and each employee gets a notice with your reason.</p>
      <div className="inline-fields">
        <Field label={closed ? 'Date' : 'From'} error={err(closed ? 'date' : 'from')}>{(a) => <input {...a} type="date" className="input" value={from} min={today} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} />}</Field>
        {!closed && <Field label="To" error={err('to')}>{(a) => <input {...a} type="date" className="input" value={to} min={from} onChange={(e) => { setTo(e.target.value); }} />}</Field>}
      </div>
      <Field label="Reason" error={err('reason')} hint="Employees see this reason.">{(a) => <input {...a} className="input" value={reason} onChange={(e) => { setReason(e.target.value); }} placeholder={closed ? 'For example: Victory Day' : 'For example: office renovation'} />}</Field>
      {cmd.error && !['date', 'from', 'to', 'reason'].includes(cmd.error.field ?? '') && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
    </Dialog>
  );
}

function ActivateDialog({ serviceId, name, onClose }: { serviceId: string; name: string; onClose: () => void }) {
  const actor = useActor();
  const cmd = useCommand();
  const toast = useToast();
  const [key] = useState(newIdempotencyKey);
  const submit = async () => {
    const r = await cmd.run((s) => s.activateService(actor, { serviceId, idempotencyKey: key }));
    if (r.ok) { toast(`${name} is active. Eligible employees can now select meals.`); onClose(); }
  };
  return (
    <Dialog open onClose={onClose} title={`Activate ${name}?`}
      footer={<><Button onClick={onClose}>Not yet</Button><Button variant="primary" pending={cmd.pending} onClick={fire(submit)}>Activate service</Button></>}>
      <p>Eligible employees will see the published menus on their calendar and can select meals before cutoff.</p>
      {cmd.error && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
    </Dialog>
  );
}
