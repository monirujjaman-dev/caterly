import { useQuery } from '../../api/hooks';
import { useActor } from '../../app/session';
import { formatClock, formatDate, formatMoney, formatWindow, MEAL_PERIOD_LABEL } from '../../lib/format';
import { Badge, ErrorState, PageHeader, Skeleton } from '../../ui/primitives';
import { PAYMENT_MODEL_LABEL, POLICY_LABEL } from '../../ui/labels';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Read-only view of the service agreements that drive every rule on the other screens (CMD-005 … CMD-009). */
export function Agreements() {
  const actor = useActor();
  const q = useQuery((s) => s.agreementsView(actor), []);
  return (
    <div className="page">
      <PageHeader title="Corporate accounts and agreements" meta="Terms are effective-dated. Past orders and invoices keep the terms they were created with." />
      {q.status === 'loading' && <Skeleton lines={8} label="Loading agreements" />}
      {q.status === 'error' && <ErrorState message={q.message} code={q.code} onRetry={q.retry} />}
      {q.status === 'success' && q.data.map(({ agreement: a, terms: t, account, services }) => (
        <section key={a.id} className="agreement" aria-labelledby={`ag-${a.id}`}>
          <header className="agreement__header">
            <div>
              <h2 id={`ag-${a.id}`} className="section-title">{account.name}</h2>
              <p className="muted"><span className="num">{a.reference}</span> · {a.name} · effective from {formatDate(a.effectiveFrom)}{a.effectiveTo ? ` to ${formatDate(a.effectiveTo)}` : ', no end date'}</p>
            </div>
            <Badge tone="success" icon="checkCircle">Active</Badge>
          </header>
          <dl className="dl dl--grid">
            <div><dt>Payment model</dt><dd>{PAYMENT_MODEL_LABEL[t.paymentModel]}<span className="t-sub">Version {t.version}, from {formatDate(t.effectiveFrom)}</span></dd></div>
            <div><dt>Company allowance</dt><dd>{t.allowance?.kind === 'fixed' ? <><span className="num">{formatMoney(t.allowance.amount)}</span> per meal</> : t.allowance?.kind === 'percent' ? `${String(t.allowance.percent)}%` : t.paymentModel === 'CompanyFunded' ? '100% of the meal' : 'None'}</dd></div>
            <div><dt>Billing</dt><dd>{t.billingFrequency}, on {t.billingBasis === 'FinalizedQuantity' ? 'finalized quantity' : 'delivered quantity'}</dd></div>
            <div><dt>Locations</dt><dd>{account.locations.map((l) => l.name).join(', ')}</dd></div>
          </dl>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Service</th>
                  <th scope="col">Meal period</th>
                  <th scope="col">Cutoff</th>
                  <th scope="col">Served</th>
                  <th scope="col">Service days</th>
                  <th scope="col">No-selection policy</th>
                </tr>
              </thead>
              <tbody>
                {services.flatMap(({ service, rulesToday, defaultItem, slots }) => slots.map(({ slot, location, cutoffToday }) => (
                  <tr key={slot.id}>
                    <th scope="row" className="t-strong">{service.name}<span className="t-sub">{location.name}</span></th>
                    <td>{MEAL_PERIOD_LABEL[slot.mealPeriod]}</td>
                    <td className="num">{formatClock(cutoffToday.time)}{cutoffToday.dayOffset === -1 ? ' the day before' : ' same day'}</td>
                    <td className="num">{formatWindow(slot.window)}</td>
                    <td>{rulesToday.operatingDays.map((d) => DAYS[d]).join(', ')}<span className="t-sub">Closed: {service.closedDates.map((c) => `${formatDate(c.date)} (${c.reason})`).join(', ') || 'none'}</span></td>
                    <td>{POLICY_LABEL[rulesToday.noSelectionPolicy]}{defaultItem && <span className="t-sub">{defaultItem.name}</span>}</td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
