import type { InvoicePaymentStatus, InvoiceStatus, PeriodState, SelectionOrigin, EmploymentStatus } from '../api/types';
import { Badge } from './primitives';

/* Status is never color alone: each badge carries text and, where there is room, an icon. */

export function PeriodStateBadge({ state }: { state: PeriodState }) {
  switch (state) {
    case 'Open': return <Badge tone="neutral" icon="clock">Open</Badge>;
    case 'Locked': return <Badge tone="warning" icon="lock">Locked, not finalized</Badge>;
    case 'Finalized': return <Badge tone="success" icon="checkCircle">Finalized</Badge>;
    case 'NotPublished': return <Badge tone="neutral" icon="info">Menu not published</Badge>;
    case 'NoService': return <Badge tone="neutral" icon="calendarX">No service</Badge>;
  }
}

export function OriginBadge({ origin }: { origin: SelectionOrigin }) {
  if (origin === 'Employee') return <Badge tone="neutral" icon="check">Employee</Badge>;
  if (origin === 'Administrator') return <Badge tone="info" icon="userCheck">Selected by admin</Badge>;
  return <Badge tone="info" icon="sparkle">Assigned automatically</Badge>;
}

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  if (status === 'Draft') return <Badge tone="neutral" icon="clipboard">Draft</Badge>;
  if (status === 'Issued') return <Badge tone="info" icon="receipt">Issued</Badge>;
  return <Badge tone="neutral" icon="slash">Void</Badge>;
}

export function PaymentStatusBadge({ status }: { status: InvoicePaymentStatus }) {
  if (status === 'Paid') return <Badge tone="success" icon="checkCircle">Paid</Badge>;
  if (status === 'PartiallyPaid') return <Badge tone="warning" icon="wallet">Partially paid</Badge>;
  return <Badge tone="neutral" icon="wallet">Unpaid</Badge>;
}

export function EmploymentBadge({ status }: { status: EmploymentStatus }) {
  if (status === 'Active') return <Badge tone="success" icon="check">Active</Badge>;
  if (status === 'Suspended') return <Badge tone="warning" icon="minusCircle">Suspended</Badge>;
  return <Badge tone="neutral" icon="minusCircle">Inactive</Badge>;
}
