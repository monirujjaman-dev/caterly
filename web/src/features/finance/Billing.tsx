import { useState } from 'react';
import type { InvoiceLine } from '../../api/types';
import { newIdempotencyKey } from '../../api/client';
import { useCommand, useNow, useQuery } from '../../api/hooks';
import { navigate, setQuery, useRoute } from '../../app/router';
import { Link } from '../../ui/Link';
import { Icon } from '../../ui/Icon';
import { useActor } from '../../app/session';
import { dhakaDate } from '../../lib/time';
import { formatCount, formatDate, formatDateTime, formatMoney, formatMonth, MEAL_PERIOD_LABEL, parseMoney } from '../../lib/format';
import { Badge, Button, Dialog, EmptyState, ErrorState, Field, InlineAlert, Money, PageHeader, Skeleton } from '../../ui/primitives';
import { useToast } from '../../ui/toast';
import { InvoiceStatusBadge, PaymentStatusBadge } from '../../ui/status';
import { PAYMENT_MODEL_LABEL } from '../../ui/labels';
import { fire } from '../../lib/util';

/*
 * Billing (CMD-043 … CMD-050, §3.8). The invoice bills the company's share only; employee
 * contributions are tracked separately. Issued invoices are never edited. VAT/tax treatment is
 * not decided, so no tax line is shown.
 */
export function Invoices({ base = '/finance' }: { base?: string | undefined }) {
  const actor = useActor();
  const list = useQuery((s) => s.listInvoices(actor), [actor.userId]);
  const [createOpen, setCreateOpen] = useState(false);
  const isFinance = actor.role === 'finance';
  return (
    <div className="page">
      <PageHeader
        title="Invoices"
        meta={isFinance ? 'Corporate invoices bill the company contribution. Employee contributions are tracked separately.' : 'Issued invoices for Nodi Software Ltd.'}
        actions={isFinance && <Button variant="primary" icon="plus" onClick={() => { setCreateOpen(true); }}>Create invoice</Button>}
      />
      {list.status === 'loading' && <Skeleton lines={6} label="Loading invoices" />}
      {list.status === 'error' && <ErrorState message={list.message} code={list.code} onRetry={list.retry} />}
      {list.status === 'success' && list.data.length === 0 && <EmptyState icon="receipt" title="No invoices yet">Invoices appear here once finance issues them.</EmptyState>}
      {list.status === 'success' && list.data.length > 0 && (
        <div className="table-wrap">
          <table className="table table--rows">
            <thead>
              <tr>
                <th scope="col">Invoice</th>
                <th scope="col">Corporate account</th>
                <th scope="col">Period</th>
                <th scope="col" className="t-num">Company amount</th>
                <th scope="col" className="t-num">Balance</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map(({ invoice: i, account, agreement, terms, paymentStatus, balance, disputes }) => (
                <tr key={i.id}>
                  <th scope="row">
                    <Link className="row-link num" to={`${base}/invoice`} query={{ id: i.id }}>{i.number}</Link>
                    <span className="t-sub">{agreement.reference} · {PAYMENT_MODEL_LABEL[terms.paymentModel]}</span>
                  </th>
                  <td>{account.name}</td>
                  <td className="num">{formatDate(i.periodFrom)} to {formatDate(i.periodTo)}</td>
                  <td className="t-num"><Money value={i.totalCompany} /></td>
                  <td className="t-num">{i.status === 'Issued' ? <Money value={balance} /> : <span className="muted">Not issued</span>}</td>
                  <td>
                    <span className="badge-pair">
                      <InvoiceStatusBadge status={i.status} />
                      {paymentStatus && <PaymentStatusBadge status={paymentStatus} />}
                      {disputes.some((d) => d.status === 'Open') && <Badge tone="danger" icon="flag">Disputed</Badge>}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {createOpen && <CreateInvoiceDialog onClose={() => { setCreateOpen(false); }} />}
    </div>
  );
}

function CreateInvoiceDialog({ onClose }: { onClose: () => void }) {
  const actor = useActor();
  const now = useNow();
  const today = dhakaDate(now);
  const cmd = useCommand();
  const toast = useToast();
  const agreements = useQuery((s) => s.agreementsView(actor), []);
  const [agreementId, setAgreementId] = useState('ag-nodi');
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [key, setKey] = useState(newIdempotencyKey);
  const chosen = agreements.status === 'success' ? agreements.data.find((a) => a.agreement.id === agreementId) : undefined;
  const submit = async () => {
    const r = await cmd.run((s) => s.generateInvoice(actor, { agreementId, from, to, idempotencyKey: key }));
    setKey(newIdempotencyKey());
    if (r.ok) {
      toast(`Draft ${r.value.number} created${r.value.pendingDates ? `. ${String(r.value.pendingDates)} meal periods are waiting for delivered quantities and were left out` : ''}.`);
      navigate('/finance/invoice', { id: r.value.id });
    }
  };
  return (
    <Dialog open onClose={onClose} title="Create invoice"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" pending={cmd.pending} onClick={fire(submit)}>Create draft</Button></>}>
      <Field label="Service agreement">
        {(a) => (
          <select {...a} className="input" value={agreementId} onChange={(e) => { setAgreementId(e.target.value); }}>
            {agreements.status === 'success' && agreements.data.map((x) => <option key={x.agreement.id} value={x.agreement.id}>{x.account.name} · {x.agreement.reference}</option>)}
          </select>
        )}
      </Field>
      {chosen && (
        <p className="muted">
          Terms in force today: {PAYMENT_MODEL_LABEL[chosen.terms.paymentModel]} · billed {chosen.terms.billingFrequency.toLowerCase()} on{' '}
          {chosen.terms.billingBasis === 'FinalizedQuantity' ? 'finalized quantity' : 'delivered quantity'}. Each service date is billed under the terms in force on that date.
        </p>
      )}
      <div className="inline-fields">
        <Field label="From">{(a) => <input {...a} type="date" className="input" value={from} onChange={(e) => { setFrom(e.target.value); }} />}</Field>
        <Field label="To" error={cmd.error?.field === 'to' ? cmd.error.message : undefined}>{(a) => <input {...a} type="date" className="input" value={to} onChange={(e) => { setTo(e.target.value); }} />}</Field>
      </div>
      <p className="muted">A draft can be recreated until it is issued. Creating it again replaces the previous draft.</p>
      {cmd.error && cmd.error.field !== 'to' && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
    </Dialog>
  );
}

function groupByDate(lines: InvoiceLine[]) {
  const m = new Map<string, InvoiceLine[]>();
  for (const l of lines) m.set(l.serviceDate, [...(m.get(l.serviceDate) ?? []), l]);
  return [...m.entries()];
}

export function InvoiceDetail({ base = '/finance' }: { base?: string | undefined }) {
  const actor = useActor();
  const { query } = useRoute();
  const id = query.get('id') ?? '';
  const q = useQuery((s) => s.getInvoice(actor, id), [id]);
  const [issueOpen, setIssueOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const isFinance = actor.role === 'finance';
  if (q.status === 'loading') return <div className="page"><Skeleton lines={10} label="Loading invoice" /></div>;
  if (q.status === 'error') return <div className="page"><ErrorState message={q.message} code={q.code} onRetry={q.retry} /></div>;
  const { invoice: i, account, agreement, terms, paymentStatus, balance, payments, disputes } = q.data;
  const qty = i.lines.reduce((a, l) => a + l.quantity, 0);
  return (
    <div className="page">
      <Link className="back-link" to={base}><Icon name="chevronLeft" size={16} />All invoices</Link>
      <PageHeader
        title={`Invoice ${i.number}`}
        meta={<span className="badge-pair"><InvoiceStatusBadge status={i.status} />{paymentStatus && <PaymentStatusBadge status={paymentStatus} />}</span>}
        actions={isFinance && (
          <>
            {i.status === 'Draft' && <Button variant="primary" icon="receipt" onClick={() => { setIssueOpen(true); }}>Issue invoice</Button>}
            {i.status === 'Issued' && <Button icon="flag" onClick={() => { setDisputeOpen(true); }}>Record dispute</Button>}
            {i.status === 'Issued' && balance > 0 && <Button variant="primary" icon="wallet" onClick={() => { setPayOpen(true); }}>Record payment</Button>}
          </>
        )}
      />
      {i.status === 'Draft' && <InlineAlert tone="info" title="Draft">This invoice is not issued yet. The customer cannot see it.</InlineAlert>}

      <div className="invoice">
        <section className="invoice__head" aria-label="Invoice details">
          <dl className="dl dl--grid">
            <div><dt>Bill to</dt><dd>{account.name}</dd></div>
            <div><dt>Service agreement</dt><dd>{agreement.reference} · {agreement.name}</dd></div>
            <div><dt>Billing period</dt><dd className="num">{formatDate(i.periodFrom)} to {formatDate(i.periodTo)} {i.periodTo.slice(0, 4)}</dd></div>
            <div><dt>Payment model</dt><dd>{PAYMENT_MODEL_LABEL[terms.paymentModel]}{terms.allowance?.kind === 'fixed' && <>, company allowance <span className="num">{formatMoney(terms.allowance.amount)}</span> per meal</>}<span className="t-sub">Terms version {terms.version}, in force from {formatDate(terms.effectiveFrom)}</span></dd></div>
            <div><dt>Billing basis</dt><dd>{terms.billingBasis === 'FinalizedQuantity' ? 'Finalized quantity' : 'Delivered quantity'}</dd></div>
            <div><dt>Issued</dt><dd className="num">{i.issuedAt ? `${formatDateTime(i.issuedAt)} by ${String(i.issuedBy)}` : 'Not issued'}</dd></div>
          </dl>
          <dl className="totals" aria-label="Totals">
            <div><dt>Gross meal value</dt><dd><Money value={i.totalGross} /></dd></div>
            <div><dt>Employee contributions, not billed here</dt><dd><Money value={i.totalEmployee} /></dd></div>
            <div className="totals__main"><dt>Company amount</dt><dd><Money value={i.totalCompany} strong /></dd></div>
            {i.status === 'Issued' && <div><dt>Paid</dt><dd><Money value={i.totalCompany - balance} /></dd></div>}
            {i.status === 'Issued' && <div className="totals__main"><dt>Balance due</dt><dd><Money value={balance} strong /></dd></div>}
          </dl>
          <p className="t-sub">VAT and tax treatment are not configured for this tenant yet, so no tax line is shown.</p>
        </section>

        <section aria-labelledby="lines-title" className="subsection">
          <h2 id="lines-title" className="subsection__title">Service dates <span className="muted num">({formatCount(qty)} meals)</span></h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Service date</th>
                  <th scope="col">Location and meal</th>
                  <th scope="col" className="t-num">Meals</th>
                  <th scope="col" className="t-num">Gross</th>
                  <th scope="col" className="t-num">Employee share</th>
                  <th scope="col" className="t-num">Company amount</th>
                </tr>
              </thead>
              <tbody>
                {groupByDate(i.lines).map(([date, lines]) => lines.map((l, n) => (
                  <tr key={`${date}-${l.locationName}-${l.mealPeriod}`}>
                    {n === 0 ? <th scope="row" rowSpan={lines.length} className="num">{formatDate(date)}</th> : null}
                    <td>{l.locationName} · {MEAL_PERIOD_LABEL[l.mealPeriod]}</td>
                    <td className="t-num">{formatCount(l.quantity)}</td>
                    <td className="t-num">{formatMoney(l.gross)}</td>
                    <td className="t-num">{formatMoney(l.employeeShare)}</td>
                    <td className="t-num t-strong">{formatMoney(l.companyShare)}</td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
        </section>

        {(payments.length > 0 || disputes.length > 0) && (
          <div className="two-col">
            <section className="subsection" aria-labelledby="pay-title">
              <h2 id="pay-title" className="subsection__title">Payments</h2>
              {payments.length === 0 ? <p className="muted">No payments recorded.</p> : (
                <ul className="timeline" role="list">
                  {payments.map((p) => (
                    <li key={p.id}>
                      <span className="t-strong"><Money value={p.amount} /> received {formatDate(p.receivedOn)}</span>
                      <span className="muted num">Reference {p.reference}</span>
                      <span className="t-sub num">Recorded by {p.recordedBy} · {formatDateTime(p.at)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="subsection" aria-labelledby="dsp-title">
              <h2 id="dsp-title" className="subsection__title">Disputes</h2>
              {disputes.length === 0 ? <p className="muted">No disputes.</p> : disputes.map((d) => <DisputeItem key={d.id} d={d} canResolve={isFinance} />)}
            </section>
          </div>
        )}
      </div>
      {issueOpen && <IssueDialog id={i.id} number={i.number} amount={i.totalCompany} account={account.name} onClose={() => { setIssueOpen(false); }} />}
      {payOpen && <PaymentDialog id={i.id} balance={balance} onClose={() => { setPayOpen(false); }} />}
      {disputeOpen && <DisputeDialog id={i.id} onClose={() => { setDisputeOpen(false); }} />}
    </div>
  );
}

function IssueDialog({ id, number, amount, account, onClose }: { id: string; number: string; amount: number; account: string; onClose: () => void }) {
  const actor = useActor();
  const cmd = useCommand();
  const toast = useToast();
  const [key] = useState(newIdempotencyKey);
  const submit = async () => {
    const r = await cmd.run((s) => s.issueInvoice(actor, { invoiceId: id, idempotencyKey: key }));
    if (r.ok) { toast(`${number} issued.`); onClose(); }
  };
  return (
    <Dialog open onClose={onClose} title={`Issue ${number}?`}
      footer={<><Button onClick={onClose}>Not yet</Button><Button variant="primary" pending={cmd.pending} onClick={fire(submit)}>Issue for {formatMoney(amount)}</Button></>}>
      <p>{account} will be billed <Money value={amount} strong />. Once issued, this invoice is never changed. Corrections are credit or debit notes.</p>
      {cmd.error && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
    </Dialog>
  );
}

function PaymentDialog({ id, balance, onClose }: { id: string; balance: number; onClose: () => void }) {
  const actor = useActor();
  const now = useNow();
  const cmd = useCommand();
  const toast = useToast();
  const [amount, setAmount] = useState((balance / 100).toFixed(2));
  const [receivedOn, setReceivedOn] = useState(dhakaDate(now));
  const [reference, setReference] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const parsed = parseMoney(amount);
  const submit = async () => {
    const r = await cmd.run((s) => s.recordPayment(actor, { invoiceId: id, amount: parsed ?? -1, receivedOn, reference, idempotencyKey: key }));
    setKey(newIdempotencyKey());
    if (r.ok) { toast(`Payment of ${formatMoney(parsed ?? 0)} recorded.`); onClose(); }
  };
  return (
    <Dialog open onClose={onClose} title="Record payment"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" pending={cmd.pending} onClick={fire(submit)}>Record {parsed ? formatMoney(parsed) : 'payment'}</Button></>}>
      <p className="muted">Balance due <Money value={balance} strong />. Part payments are allowed.</p>
      <Field label="Amount received (BDT)" error={cmd.error?.field === 'amount' ? cmd.error.message : parsed === null && amount ? 'Enter an amount like 15000 or 15,000.50.' : undefined}>
        {(a) => <input {...a} className="input input--short num" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); }} />}
      </Field>
      <Field label="Received on" error={cmd.error?.field === 'receivedOn' ? cmd.error.message : undefined}>
        {(a) => <input {...a} type="date" className="input input--short" value={receivedOn} onChange={(e) => { setReceivedOn(e.target.value); }} />}
      </Field>
      <Field label="Bank or cheque reference" error={cmd.error?.field === 'reference' ? cmd.error.message : undefined}>
        {(a) => <input {...a} className="input" value={reference} onChange={(e) => { setReference(e.target.value); }} />}
      </Field>
      {cmd.error && !cmd.error.field && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
    </Dialog>
  );
}

function DisputeDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const actor = useActor();
  const cmd = useCommand();
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [owner, setOwner] = useState(actor.name);
  const [key, setKey] = useState(newIdempotencyKey);
  const parsed = parseMoney(amount);
  const submit = async () => {
    const r = await cmd.run((s) => s.openDispute(actor, { invoiceId: id, amount: parsed ?? -1, reason, owner, idempotencyKey: key }));
    setKey(newIdempotencyKey());
    if (r.ok) { toast('Dispute recorded.'); onClose(); }
  };
  return (
    <Dialog open onClose={onClose} title="Record dispute"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" pending={cmd.pending} onClick={fire(submit)}>Record dispute</Button></>}>
      <Field label="Disputed amount (BDT)" error={cmd.error?.field === 'amount' ? cmd.error.message : undefined}>
        {(a) => <input {...a} className="input input--short num" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); }} />}
      </Field>
      <Field label="Reason" error={cmd.error?.field === 'reason' ? cmd.error.message : undefined}>
        {(a) => <textarea {...a} className="input" rows={2} value={reason} onChange={(e) => { setReason(e.target.value); }} placeholder="For example: 14 meals on 12 Oct were not delivered" />}
      </Field>
      <Field label="Owner" error={cmd.error?.field === 'owner' ? cmd.error.message : undefined}>
        {(a) => <input {...a} className="input" value={owner} onChange={(e) => { setOwner(e.target.value); }} />}
      </Field>
    </Dialog>
  );
}

function DisputeItem({ d, canResolve }: { d: import('../../api/types').InvoiceDispute; canResolve: boolean }) {
  const actor = useActor();
  const cmd = useCommand();
  const [note, setNote] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  return (
    <div className="dispute">
      <p className="t-strong"><Badge tone={d.status === 'Open' ? 'danger' : 'success'} icon={d.status === 'Open' ? 'flag' : 'checkCircle'}>{d.status}</Badge> <Money value={d.amount} /> · owner {d.owner}</p>
      <ul className="timeline" role="list">
        {d.history.map((h) => <li key={`${String(h.at)}-${h.note}`}><span>{h.note}</span><span className="t-sub num">{h.actorName} · {formatDateTime(h.at)}</span></li>)}
      </ul>
      {canResolve && d.status === 'Open' && (
        <div className="inline-fields">
          <Field label="Resolution" error={cmd.error?.field === 'note' ? cmd.error.message : undefined}>{(a) => <input {...a} className="input" value={note} onChange={(e) => { setNote(e.target.value); }} />}</Field>
          <Button pending={cmd.pending} onClick={fire(async () => { await cmd.run((s) => s.resolveDispute(actor, { disputeId: d.id, note, idempotencyKey: key })); setKey(newIdempotencyKey()); })}>Resolve</Button>
        </div>
      )}
    </div>
  );
}

/** §3.8: employee contributions are recorded with settlement status; the collection channel is not decided. */
export function Contributions() {
  const actor = useActor();
  const now = useNow();
  const { query } = useRoute();
  const month = query.get('month') ?? dhakaDate(now).slice(0, 7);
  const q = useQuery((s) => s.contributions(actor, month), [month]);
  const [settle, setSettle] = useState<{ employeeId: string; name: string; outstanding: number } | null>(null);
  const rows = q.status === 'success' ? q.data.rows : [];
  const total = q.status === 'success' ? q.data.totalAmount : 0;
  const outstanding = q.status === 'success' ? q.data.totalOutstanding : 0;
  return (
    <div className="page">
      <PageHeader
        title="Employee contributions"
        meta="Each employee's share of finalized meals under shared-allowance and employee-funded agreements."
        actions={
          <Field label="Month">
            {(a) => <input {...a} type="month" className="input" value={month} onChange={(e) => { setQuery('month', e.target.value || undefined); }} />}
          </Field>
        }
      />
      <InlineAlert tone="info" title="How contributions are collected is not decided">
        Online payment, payroll deduction or another method still needs a decision. For now, record each settlement with a reference.
      </InlineAlert>
      {q.status === 'loading' && <Skeleton lines={8} label="Loading contributions" />}
      {q.status === 'error' && <ErrorState message={q.message} code={q.code} onRetry={q.retry} />}
      {q.status === 'success' && rows.length === 0 && <EmptyState icon="wallet" title={`No employee contributions in ${formatMonth(month)}`} />}
      {q.status === 'success' && rows.length > 0 && (
        <>
          <dl className="summary-row">
            <div><dt>Employees</dt><dd className="num">{formatCount(rows.length)}</dd></div>
            <div><dt>Contributions</dt><dd><Money value={total} /></dd></div>
            <div><dt>Outstanding</dt><dd><Money value={outstanding} strong /></dd></div>
          </dl>
          <div className="table-wrap">
            <table className="table table--rows">
              <thead>
                <tr>
                  <th scope="col">Employee</th>
                  <th scope="col">Location</th>
                  <th scope="col" className="t-num">Meals</th>
                  <th scope="col" className="t-num">Contribution</th>
                  <th scope="col" className="t-num">Settled</th>
                  <th scope="col" className="t-num">Outstanding</th>
                  <th scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 80).map((r) => (
                  <tr key={r.employeeId}>
                    <th scope="row" className="t-strong">{r.name}<span className="t-sub num">{r.code}</span></th>
                    <td>{r.locationName}</td>
                    <td className="t-num">{formatCount(r.meals)}</td>
                    <td className="t-num">{formatMoney(r.amount)}</td>
                    <td className="t-num">{formatMoney(r.settled)}</td>
                    <td className="t-num t-strong">{formatMoney(r.outstanding)}</td>
                    <td className="t-actions">{r.outstanding > 0 ? <Button size="sm" variant="quiet" onClick={() => { setSettle({ employeeId: r.employeeId, name: r.name, outstanding: r.outstanding }); }}>Record settlement</Button> : <Badge tone="success" icon="check">Settled</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {settle && <SettlementDialog month={month} {...settle} onClose={() => { setSettle(null); }} />}
    </div>
  );
}

function SettlementDialog({ month, employeeId, name, outstanding, onClose }: { month: string; employeeId: string; name: string; outstanding: number; onClose: () => void }) {
  const actor = useActor();
  const cmd = useCommand();
  const toast = useToast();
  const [amount, setAmount] = useState((outstanding / 100).toFixed(2));
  const [reference, setReference] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const parsed = parseMoney(amount);
  const submit = async () => {
    const r = await cmd.run((s) => s.recordSettlement(actor, { employeeId, month, amount: parsed ?? -1, reference, idempotencyKey: key }));
    setKey(newIdempotencyKey());
    if (r.ok) { toast(`Settlement recorded for ${name}.`); onClose(); }
  };
  return (
    <Dialog open onClose={onClose} title={`Record settlement for ${name}`}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" pending={cmd.pending} onClick={fire(submit)}>Record settlement</Button></>}>
      <p className="muted">Outstanding for {formatMonth(month)}: <Money value={outstanding} strong /></p>
      <Field label="Amount (BDT)" error={cmd.error?.field === 'amount' ? cmd.error.message : undefined}>
        {(a) => <input {...a} className="input input--short num" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); }} />}
      </Field>
      <Field label="Reference" error={cmd.error?.field === 'reference' ? cmd.error.message : undefined}>
        {(a) => <input {...a} className="input" value={reference} onChange={(e) => { setReference(e.target.value); }} />}
      </Field>
    </Dialog>
  );
}
