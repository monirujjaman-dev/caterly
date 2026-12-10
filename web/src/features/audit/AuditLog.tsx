import { useState } from 'react';
import { useQuery } from '../../api/hooks';
import { setQuery, useRoute } from '../../app/router';
import { useActor } from '../../app/session';
import { formatDateTime } from '../../lib/format';
import { EmptyState, ErrorState, Field, PageHeader, Pagination, Skeleton, Button } from '../../ui/primitives';
import { Input } from '@/components/ui/input';

const ACTION_LABEL: Record<string, string> = {
  'selection.created': 'Selection made',
  'selection.changed': 'Selection changed',
  'selection.cancelled': 'Selection cancelled',
  'selection.overridden': 'Override after cutoff',
  'selection.policy_assigned': 'Assigned by admin (policy)',
  'period.finalized': 'Finalized',
  'snapshot.adjusted': 'Adjustment',
  'fulfilment.planned': 'Planned recorded',
  'fulfilment.prepared': 'Prepared recorded',
  'fulfilment.dispatched': 'Dispatched recorded',
  'fulfilment.delivered': 'Delivered recorded',
  'fulfilment.discrepancy': 'Discrepancy',
  'menu.published': 'Menu published',
  'menu.item_unavailable': 'Item made unavailable',
  'employee.added': 'Employee added',
  'employee.imported': 'Employees imported',
  'employee.status_changed': 'Status changed',
  'eligibility.changed': 'Eligibility changed',
  'invoice.drafted': 'Invoice drafted',
  'invoice.issued': 'Invoice issued',
  'payment.recorded': 'Payment recorded',
  'dispute.opened': 'Dispute opened',
  'dispute.resolved': 'Dispute resolved',
  'contribution.settled': 'Contribution settled',
};

const PAGE = 25;

/** Audit: actor, action, entity, time, old and new value, and reason where required. */
export function AuditLog() {
  const actor = useActor();
  const { query } = useRoute();
  const text = query.get('q') ?? '';
  const page = Number(query.get('page') ?? '1');
  const [draft, setDraft] = useState(text);
  const q = useQuery((s) => s.auditLog(actor, { query: text, page, pageSize: PAGE }), [text, page]);
  return (
    <div className="page">
      <PageHeader title="Audit log" meta={actor.role === 'corporateAdmin' ? 'Changes to Nodi Software Ltd records, newest first.' : 'Every recorded change, newest first. Entries cannot be edited.'} />
      <form className="filters" role="search" onSubmit={(e) => { e.preventDefault(); setQuery('q', draft || undefined); setQuery('page', undefined); }}>
        <Field label="Search">{(a) => <Input {...a} type="search" value={draft} onChange={(e) => { setDraft(e.target.value); }} placeholder="Person, action, reason or record" />}</Field>
        <Button type="submit" icon="search">Search</Button>
      </form>
      {q.status === 'loading' && <Skeleton lines={10} label="Loading audit log" />}
      {q.status === 'error' && <ErrorState message={q.message} code={q.code} onRetry={q.retry} />}
      {q.status === 'success' && q.data.total === 0 && <EmptyState icon="history" title="No matching entries" />}
      {q.status === 'success' && q.data.total > 0 && (
        <>
          <div className="table-wrap">
            <table className="table table--rows">
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Who</th>
                  <th scope="col">What</th>
                  <th scope="col">Record</th>
                  <th scope="col">Change</th>
                </tr>
              </thead>
              <tbody>
                {q.data.rows.map((a) => (
                  <tr key={a.id}>
                    <td className="num nowrap">{formatDateTime(a.at)}</td>
                    <td>{a.actorName}<span className="t-sub">{a.actorRole === 'corporateAdmin' ? 'Corporate admin' : a.actorRole === 'system' ? 'System' : a.actorRole.charAt(0).toUpperCase() + a.actorRole.slice(1)}</span></td>
                    <td className="t-strong">{ACTION_LABEL[a.action] ?? a.action}</td>
                    <td>{a.entity}</td>
                    <td>
                      {a.oldValue && <span className="change-old">{a.oldValue}</span>}
                      {a.oldValue && a.newValue && <span className="change-arrow" aria-label="changed to"> → </span>}
                      {a.newValue && <span>{a.newValue}</span>}
                      {a.reason && <span className="t-sub">Reason: {a.reason}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageSize={PAGE} total={q.data.total} onPage={(n) => { setQuery('page', String(n)); }} />
        </>
      )}
    </div>
  );
}
