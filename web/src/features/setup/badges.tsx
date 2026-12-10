import { Badge } from '../../ui/primitives';

export function ServiceStatusBadge({ status, label }: { status: 'Draft' | 'Active'; label?: string }) {
  return status === 'Active'
    ? <Badge tone="success" icon="checkCircle">{label ? `${label}: active` : 'Active'}</Badge>
    : <Badge tone="neutral" icon="clipboard">{label ? `${label}: draft` : 'Draft'}</Badge>;
}

export function AgreementStatusBadge({ status }: { status: 'Draft' | 'Active' | 'Scheduled' }) {
  if (status === 'Active') return <Badge tone="success" icon="checkCircle">Active</Badge>;
  if (status === 'Scheduled') return <Badge tone="info" icon="calendar">Starts later</Badge>;
  return <Badge tone="neutral" icon="clipboard">Draft</Badge>;
}

export function VersionBadge({ state }: { state: 'past' | 'current' | 'scheduled' }) {
  if (state === 'current') return <Badge tone="success" icon="check">In force</Badge>;
  if (state === 'scheduled') return <Badge tone="info" icon="calendar">Scheduled</Badge>;
  return <Badge tone="neutral" icon="history">Ended</Badge>;
}
