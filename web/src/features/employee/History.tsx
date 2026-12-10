import { useQuery } from '../../api/hooks';
import { useActor } from '../../app/session';
import { formatDate, formatDateTime, formatMoney, MEAL_PERIOD_LABEL } from '../../lib/format';
import { Badge, EmptyState, ErrorState, PageHeader, Skeleton } from '../../ui/primitives';
import { OriginBadge } from '../../ui/status';
import { must } from '../../lib/util';

/** CMD-013 / CMD-035: an employee sees their own selection history, including changes and cancellations. */
export function History() {
  const actor = useActor();
  const q = useQuery((s) => s.employeeHistory(actor, must(actor.employeeId)), [actor.employeeId]);
  return (
    <div className="page page--narrow-mobile">
      <PageHeader title="Meal history" meta="Every selection, change and cancellation on your account, newest first." />
      {q.status === 'loading' && <Skeleton lines={8} label="Loading history" />}
      {q.status === 'error' && <ErrorState message={q.message} code={q.code} onRetry={q.retry} />}
      {q.status === 'success' && q.data.length === 0 && <EmptyState icon="history" title="No meals yet">Selections you make appear here.</EmptyState>}
      {q.status === 'success' && q.data.length > 0 && (
        <ul className="history" role="list">
          {q.data.slice(0, 60).map((h) => (
            <li key={h.id} className="history__row" data-cancelled={!!h.cancelledAt || undefined}>
              <div className="history__date">
                <span className="t-strong num">{formatDate(h.serviceDate)}</span>
                <span className="t-sub">{MEAL_PERIOD_LABEL[h.mealPeriod]}</span>
              </div>
              <div className="history__main">
                <span className="history__item">{h.itemName}</span>
                <span className="history__badges">
                  <OriginBadge origin={h.origin} />
                  {h.cancelledAt ? (
                    <Badge tone={h.cancelReason?.startsWith('Item unavailable') ? 'danger' : 'neutral'} icon="slash">
                      {h.cancelReason === 'Changed' ? 'Changed' : h.cancelReason?.startsWith('Item unavailable') ? 'Cancelled: item unavailable' : 'Cancelled'}
                    </Badge>
                  ) : h.finalized ? (
                    <Badge tone="success" icon="checkCircle">Finalized</Badge>
                  ) : (
                    <Badge tone="neutral" icon="clock">Active</Badge>
                  )}
                </span>
                <span className="t-sub num">{h.actorName === actor.name ? 'You' : h.actorName} · {formatDateTime(h.at)}</span>
              </div>
              <div className="history__amount">
                {h.share && (
                  <>
                    <span className="num t-strong">{formatMoney(h.share.employee)}</span>
                    <span className="t-sub">your share</span>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
