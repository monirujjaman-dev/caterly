import { useState } from 'react';
import type { User } from '../../api/types';
import { newIdempotencyKey } from '../../api/client';
import { useCommand, useQuery } from '../../api/hooks';
import { useActor } from '../../app/session';
import { formatDateTime } from '../../lib/format';
import { fire } from '../../lib/util';
import { Badge, Button, Dialog, EmptyState, ErrorState, Field, InlineAlert, PageHeader, Skeleton } from '../../ui/primitives';
import { useToast } from '../../ui/toast';
import { ROLE_LABEL } from '../../ui/labels';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';

/*
 * Users and roles (CMD-012, CMD-014, CMD-020): every person signs in with their own mobile
 * number; a corporate admin is always scoped to one account and chosen locations. Every change is
 * audited. No SMS vendor is assumed, so an invitation is shown as a link to share.
 */


const ROLE_HINT: Record<User['role'], string> = {
  cateringAdmin: 'Accounts, agreements, services, users and roles.',
  operator: 'Menus, cutoff, finalization and adjustments.',
  kitchen: 'Production and delivery quantities.',
  finance: 'Invoices, payments, disputes and contributions.',
  corporateAdmin: 'Employees and meal selections for one company, at chosen locations.',
};

function StatusBadge({ status }: { status: User['status'] }) {
  if (status === 'Active') return <Badge tone="success" icon="check">Active</Badge>;
  if (status === 'Invited') return <Badge tone="info" icon="clock">Invited</Badge>;
  return <Badge tone="neutral" icon="minusCircle">Deactivated</Badge>;
}

export function Users() {
  const actor = useActor();
  const q = useQuery((s) => s.listUsers(actor), [actor.userId]);
  const accounts = useQuery((s) => ({ ok: true as const, value: s.state.accounts }), []);
  const [invite, setInvite] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  return (
    <div className="page">
      <PageHeader title="Users and roles" meta="Each person signs in with their own mobile number. Role and scope changes are recorded in the audit log." actions={<Button variant="primary" icon="plus" onClick={() => { setInvite(true); }}>Invite user</Button>} />
      {q.status === 'loading' && <Skeleton lines={8} label="Loading users" />}
      {q.status === 'error' && <ErrorState message={q.message} code={q.code} onRetry={q.retry} />}
      {q.status === 'success' && q.data.length === 0 && <EmptyState icon="users" title="No users yet" />}
      {q.status === 'success' && q.data.length > 0 && (
        <div className="table-wrap">
          <table className="table table--rows table--stack" aria-label="Users">
            <thead><tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Scope</th><th scope="col">Status</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
            <tbody>
              {q.data.map(({ user: u, account }) => (
                <tr key={u.id}>
                  <th scope="row" className="t-strong">{u.name}{u.id === actor.userId && <span className="t-sub">You</span>}<span className="t-sub num">{u.phone}</span></th>
                  <td data-label="Role">{ROLE_LABEL[u.role]}</td>
                  <td data-label="Scope">{u.role === 'corporateAdmin' ? <>{account?.name}<span className="t-sub">{(u.locationIds ?? []).map((l) => account?.locations.find((x) => x.id === l)?.name).join(', ')}</span></> : <span className="muted">All of Ranna Ghor Catering</span>}</td>
                  <td data-label="Status"><StatusBadge status={u.status} />{u.status === 'Invited' && <span className="t-sub num">{formatDateTime(u.invitedAt)}</span>}</td>
                  <td className="t-actions"><Button size="sm" variant="quiet" onClick={() => { setEditing(u); }}>Edit</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {invite && <UserDialog accounts={accounts.status === 'success' ? accounts.data : []} onClose={() => { setInvite(false); }} />}
      {editing && <UserDialog user={editing} self={editing.id === actor.userId} accounts={accounts.status === 'success' ? accounts.data : []} onClose={() => { setEditing(null); }} />}
    </div>
  );
}

function UserDialog({ user, self, accounts, onClose }: { user?: User; self?: boolean; accounts: import('../../api/types').CorporateAccount[]; onClose: () => void }) {
  const actor = useActor();
  const cmd = useCommand();
  const toast = useToast();
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [role, setRole] = useState<User['role']>(user?.role ?? 'operator');
  const [accountId, setAccountId] = useState(user?.accountId ?? accounts[0]?.id ?? '');
  const [locationIds, setLocationIds] = useState<string[]>(user?.locationIds ?? []);
  const [invited, setInvited] = useState<User | null>(null);
  const [key, setKey] = useState(newIdempotencyKey);
  const account = accounts.find((a) => a.id === accountId);
  const err = (f: string) => (cmd.error?.field === f ? cmd.error.message : undefined);
  const scope = role === 'corporateAdmin' ? { accountId, locationIds } : {};
  const save = async () => {
    const r = user
      ? await cmd.run((s) => s.updateUser(actor, { userId: user.id, role, ...scope, idempotencyKey: key }))
      : await cmd.run((s) => s.inviteUser(actor, { name, phone, role, ...scope, idempotencyKey: key }));
    setKey(newIdempotencyKey());
    if (!r.ok) return;
    if (user) { toast(`${user.name} updated.`); onClose(); } else setInvited(r.value as User);
  };
  const setStatus = async (status: 'Active' | 'Deactivated') => {
    if (!user) return;
    const r = await cmd.run((s) => s.setUserStatus(actor, { userId: user.id, status, idempotencyKey: key }));
    setKey(newIdempotencyKey());
    if (r.ok) { toast(`${user.name} ${status === 'Active' ? 'reactivated' : 'deactivated'}.`); onClose(); }
  };

  if (invited) {
    return (
      <Dialog open onClose={onClose} title="Invitation ready" footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
        <InlineAlert tone="success" title={`${invited.name} is invited as ${ROLE_LABEL[invited.role].toLowerCase()}.`}>
          Share this sign-in link with them. They sign in with {invited.phone}.
        </InlineAlert>
        <p className="code-line">caterly.app/join/{invited.id}</p>
        <p className="t-sub">No SMS or email provider is chosen yet, so Caterly does not send the link itself.</p>
      </Dialog>
    );
  }

  return (
    <Dialog open onClose={onClose} variant="sheet" title={user ? `Edit ${user.name}` : 'Invite user'}
      footer={
        <>
          {user && !self && (user.status === 'Deactivated'
            ? <Button variant="tertiary" pending={cmd.pending} onClick={fire(() => setStatus('Active'))}>Reactivate</Button>
            : <Button variant="tertiary" pending={cmd.pending} onClick={fire(() => setStatus('Deactivated'))}>Deactivate</Button>)}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" pending={cmd.pending} onClick={fire(save)}>{user ? 'Save changes' : 'Send invitation'}</Button>
        </>
      }>
      {!user && (
        <>
          <Field label="Full name" error={err('name')}>{(a) => <Input {...a} value={name} onChange={(e) => { setName(e.target.value); }} autoComplete="off" />}</Field>
          <Field label="Mobile number" hint="Used to sign in. 11 digits, starting with 01." error={err('phone')}>{(a) => <Input {...a} className="max-w-56 num" inputMode="tel" value={phone} onChange={(e) => { setPhone(e.target.value); }} autoComplete="off" />}</Field>
        </>
      )}
      {self && <InlineAlert tone="info">You cannot change your own role or deactivate yourself. Ask another catering admin.</InlineAlert>}
      <Field label="Role" hint={ROLE_HINT[role]}>
        {(a) => (
          <NativeSelect {...a} value={role} disabled={self} onChange={(e) => { setRole(e.target.value as User['role']); }}>
            {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </NativeSelect>
        )}
      </Field>
      {role === 'corporateAdmin' && (
        <>
          <Field label="Corporate account" error={err('accountId')}>
            {(a) => <NativeSelect {...a} value={accountId} onChange={(e) => { setAccountId(e.target.value); setLocationIds([]); }}>{accounts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</NativeSelect>}
          </Field>
          <fieldset className="checks">
            <legend className="field__label">Permitted locations (CMD-014)</legend>
            {(account?.locations ?? []).map((l) => (
              <label key={l.id} className="check"><input type="checkbox" checked={locationIds.includes(l.id)} onChange={(e) => { setLocationIds(e.target.checked ? [...locationIds, l.id] : locationIds.filter((x) => x !== l.id)); }} />{l.name}</label>
            ))}
            {err('locationIds') && <p className="field__error">{err('locationIds')}</p>}
          </fieldset>
        </>
      )}
      {cmd.error && !['name', 'phone', 'accountId', 'locationIds'].includes(cmd.error.field ?? '') && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
    </Dialog>
  );
}
