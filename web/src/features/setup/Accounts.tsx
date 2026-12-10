import { useState } from 'react';
import { newIdempotencyKey } from '../../api/client';
import { useCommand, useQuery } from '../../api/hooks';
import { navigate, useRoute } from '../../app/router';
import { useActor } from '../../app/session';
import { formatCount, formatDate } from '../../lib/format';
import { fire } from '../../lib/util';
import { Icon } from '../../ui/Icon';
import { Link } from '../../ui/Link';
import { Badge, Button, Dialog, EmptyState, ErrorState, Field, InlineAlert, PageHeader, Skeleton } from '../../ui/primitives';
import { useToast } from '../../ui/toast';
import { PAYMENT_MODEL_LABEL } from '../../ui/labels';
import { AgreementStatusBadge, ServiceStatusBadge } from './badges';
import { TermsFields } from './terms';
import { emptyTerms, termsPayload, type TermsDraft } from './termsModel';

/* Catering admin: corporate accounts (CMD-005) with locations, departments and contacts (CMD-008). */

export function Accounts() {
  const actor = useActor();
  const q = useQuery((s) => s.setupOverview(actor), [actor.userId]);
  const [open, setOpen] = useState(false);
  return (
    <div className="page">
      <PageHeader
        title="Corporate accounts"
        meta="The companies Ranna Ghor Catering serves, with their agreements and services."
        actions={<Button variant="primary" icon="plus" onClick={() => { setOpen(true); }}>Add corporate account</Button>}
      />
      {q.status === 'loading' && <Skeleton lines={6} label="Loading corporate accounts" />}
      {q.status === 'error' && <ErrorState message={q.message} code={q.code} onRetry={q.retry} />}
      {q.status === 'success' && q.data.length === 0 && (
        <EmptyState icon="building" title="No corporate accounts yet" action={<Button variant="primary" icon="plus" onClick={() => { setOpen(true); }}>Add corporate account</Button>}>
          Add the first company you serve, then its locations and agreement.
        </EmptyState>
      )}
      {q.status === 'success' && q.data.length > 0 && (
        <div className="table-wrap">
          <table className="table table--rows table--stack" aria-label="Corporate accounts">
            <thead>
              <tr>
                <th scope="col">Corporate account</th>
                <th scope="col">Locations</th>
                <th scope="col" className="t-num">Agreements</th>
                <th scope="col">Services</th>
                <th scope="col" className="t-num">Active employees</th>
                <th scope="col" className="t-num">Corporate admins</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((r) => (
                <tr key={r.account.id}>
                  <th scope="row">
                    <Link className="row-link" to="/setup/account" query={{ id: r.account.id }}>{r.account.name}</Link>
                    <span className="t-sub">{r.account.contacts[0] ? `Contact: ${r.account.contacts[0].name}` : 'No contact yet'}</span>
                  </th>
                  <td data-label="Locations">{r.account.locations.map((l) => l.name).join(', ') || <span className="muted">None yet</span>}</td>
                  <td className="t-num" data-label="Agreements">{formatCount(r.agreements)}</td>
                  <td data-label="Services">
                    <span className="badge-pair">
                      {r.activeServices > 0 && <Badge tone="success" icon="checkCircle">{`${String(r.activeServices)} active`}</Badge>}
                      {r.draftServices > 0 && <Badge tone="neutral" icon="clipboard">{`${String(r.draftServices)} draft`}</Badge>}
                      {r.activeServices + r.draftServices === 0 && <span className="muted">None</span>}
                    </span>
                  </td>
                  <td className="t-num" data-label="Active employees">{formatCount(r.employees)}</td>
                  <td className="t-num" data-label="Corporate admins">{formatCount(r.admins)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && <AddAccountDialog onClose={() => { setOpen(false); }} />}
    </div>
  );
}

function AddAccountDialog({ onClose }: { onClose: () => void }) {
  const actor = useActor();
  const cmd = useCommand();
  const [name, setName] = useState('');
  const [key] = useState(newIdempotencyKey);
  const submit = async () => {
    const r = await cmd.run((s) => s.addAccount(actor, { name, idempotencyKey: key }));
    if (r.ok) navigate('/setup/account', { id: r.value.id });
  };
  return (
    <Dialog open onClose={onClose} title="Add corporate account"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" pending={cmd.pending} onClick={fire(submit)}>Add account</Button></>}>
      <Field label="Company name" error={cmd.error?.field === 'name' ? cmd.error.message : undefined} hint="Next, add its locations, a contact person and the service agreement.">
        {(a) => <input {...a} className="input" value={name} onChange={(e) => { setName(e.target.value); }} autoComplete="organization" />}
      </Field>
      {cmd.error && cmd.error.field !== 'name' && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
    </Dialog>
  );
}

type AccountDialog = 'location' | 'department' | 'contact' | 'agreement' | null;

export function AccountDetail() {
  const actor = useActor();
  const { query } = useRoute();
  const id = query.get('id') ?? '';
  const q = useQuery((s) => s.accountDetail(actor, id), [id]);
  const [dialog, setDialog] = useState<AccountDialog>(null);
  if (q.status === 'loading') return <div className="page"><Skeleton lines={10} label="Loading corporate account" /></div>;
  if (q.status === 'error') return <div className="page"><ErrorState message={q.message} code={q.code} onRetry={q.retry} /></div>;
  const { account, agreements, admins, employeesByLocation } = q.data;
  const close = () => { setDialog(null); };
  return (
    <div className="page">
      <Link className="back-link" to="/setup"><Icon name="chevronLeft" size={16} />Corporate accounts</Link>
      <PageHeader title={account.name} meta="Locations, contacts and departments are shared by all of this company's agreements." actions={<Button variant="primary" icon="plus" onClick={() => { setDialog('agreement'); }}>New service agreement</Button>} />

      <section className="subsection" aria-labelledby="ag-title">
        <h2 id="ag-title" className="subsection__title">Service agreements</h2>
        {agreements.length === 0 ? (
          <EmptyState icon="book" title="No agreement yet">Add the service agreement that sets the payment model, billing and services.</EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table table--rows table--stack" aria-label="Service agreements">
              <thead><tr><th scope="col">Agreement</th><th scope="col">Terms in force today</th><th scope="col">Services</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {agreements.map(({ agreement: a, terms, status, services }) => (
                  <tr key={a.id}>
                    <th scope="row"><Link className="row-link" to="/setup/agreement" query={{ id: a.id }}>{a.reference} · {a.name}</Link><span className="t-sub">From {formatDate(a.effectiveFrom)} {a.effectiveFrom.slice(0, 4)}</span></th>
                    <td data-label="Terms today">{PAYMENT_MODEL_LABEL[terms.paymentModel]}<span className="t-sub">Version {terms.version}</span></td>
                    <td data-label="Services"><span className="badge-pair">{services.map((s) => <ServiceStatusBadge key={s.id} status={s.status} label={s.name} />)}{services.length === 0 && <span className="muted">None</span>}</span></td>
                    <td data-label="Status"><AgreementStatusBadge status={status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="two-col">
        <section className="subsection subsection--ruled" aria-labelledby="loc-title">
          <div className="subsection__head">
            <h2 id="loc-title" className="subsection__title">Locations</h2>
            <Button size="sm" icon="plus" onClick={() => { setDialog('location'); }}>Add location</Button>
          </div>
          {account.locations.length === 0 ? <p className="muted">No locations yet. Every service is delivered to a location.</p> : (
            <ul className="timeline" role="list">
              {account.locations.map((l) => (
                <li key={l.id}><span className="t-strong">{l.name}</span><span className="muted">{l.address}</span><span className="t-sub num">{formatCount(employeesByLocation[l.id] ?? 0)} active employees</span></li>
              ))}
            </ul>
          )}
        </section>
        <section className="subsection subsection--ruled" aria-labelledby="con-title">
          <div className="subsection__head">
            <h2 id="con-title" className="subsection__title">Contacts</h2>
            <Button size="sm" icon="plus" onClick={() => { setDialog('contact'); }}>Add contact</Button>
          </div>
          {account.contacts.length === 0 ? <p className="muted">No contact yet. A service cannot be activated without one.</p> : (
            <ul className="timeline" role="list">
              {account.contacts.map((c) => <li key={c.id}><span className="t-strong">{c.name}</span><span className="muted">{c.role}</span><span className="t-sub num">{c.phone}</span></li>)}
            </ul>
          )}
        </section>
      </div>

      <div className="two-col">
        <section className="subsection subsection--ruled" aria-labelledby="dep-title">
          <div className="subsection__head">
            <h2 id="dep-title" className="subsection__title">Departments</h2>
            <Button size="sm" icon="plus" onClick={() => { setDialog('department'); }}>Add department</Button>
          </div>
          {account.departments.length === 0 ? <p className="muted">Departments are optional. They group employees in reports.</p> : (
            <p>{account.departments.map((d) => d.name).join(', ')}</p>
          )}
        </section>
        <section className="subsection subsection--ruled" aria-labelledby="adm-title">
          <div className="subsection__head">
            <h2 id="adm-title" className="subsection__title">Corporate admins</h2>
            <Button size="sm" variant="tertiary" onClick={() => { navigate('/setup/users'); }}>Manage users</Button>
          </div>
          {admins.length === 0 ? <p className="muted">No corporate admin yet. Invite one from Users and roles.</p> : (
            <ul className="timeline" role="list">
              {admins.map((u) => (
                <li key={u.id}>
                  <span className="t-strong">{u.name}</span>
                  <span className="muted">{(u.locationIds ?? []).map((l) => account.locations.find((x) => x.id === l)?.name).join(', ')}</span>
                  <span className="t-sub">{u.status}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {dialog === 'location' && <SimpleDialog title="Add location" submitLabel="Add location" onClose={close} fields={[{ key: 'name', label: 'Location name' }, { key: 'address', label: 'Delivery address' }]} run={(s, v, k) => s.addLocation(actor, { accountId: account.id, name: v.name ?? '', address: v.address ?? '', idempotencyKey: k })} />}
      {dialog === 'department' && <SimpleDialog title="Add department" submitLabel="Add department" onClose={close} fields={[{ key: 'name', label: 'Department name' }]} run={(s, v, k) => s.addDepartment(actor, { accountId: account.id, name: v.name ?? '', idempotencyKey: k })} />}
      {dialog === 'contact' && <SimpleDialog title="Add contact" submitLabel="Add contact" onClose={close} fields={[{ key: 'name', label: 'Full name' }, { key: 'role', label: 'Role at the company' }, { key: 'phone', label: 'Mobile number', hint: '11 digits, starting with 01.' }]} run={(s, v, k) => s.addContact(actor, { accountId: account.id, name: v.name ?? '', role: v.role ?? '', phone: v.phone ?? '', idempotencyKey: k })} />}
      {dialog === 'agreement' && <NewAgreementDialog accountId={account.id} onClose={close} />}
    </div>
  );
}

type Runner = (s: import('../../mock/server').MockServer, values: Record<string, string>, key: string) => import('../../api/types').CommandResult<unknown>;

function SimpleDialog({ title, submitLabel, fields, run, onClose }: { title: string; submitLabel: string; fields: { key: string; label: string; hint?: string }[]; run: Runner; onClose: () => void }) {
  const cmd = useCommand();
  const toast = useToast();
  const [values, setValues] = useState<Record<string, string>>({});
  const [key] = useState(newIdempotencyKey);
  const submit = async () => {
    const r = await cmd.run((s) => run(s, values, key));
    if (r.ok) { toast(`${title.replace(/^Add /, '').replace(/^./, (c) => c.toUpperCase())} added.`); onClose(); }
  };
  return (
    <Dialog open onClose={onClose} title={title} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" pending={cmd.pending} onClick={fire(submit)}>{submitLabel}</Button></>}>
      {fields.map((f) => (
        <Field key={f.key} label={f.label} hint={f.hint} error={cmd.error?.field === f.key ? cmd.error.message : undefined}>
          {(a) => <input {...a} className="input" value={values[f.key] ?? ''} onChange={(e) => { setValues({ ...values, [f.key]: e.target.value }); }} />}
        </Field>
      ))}
      {cmd.error && !fields.some((f) => f.key === cmd.error?.field) && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
    </Dialog>
  );
}


function NewAgreementDialog({ accountId, onClose }: { accountId: string; onClose: () => void }) {
  const actor = useActor();
  const cmd = useCommand();
  const [reference, setReference] = useState('');
  const [name, setName] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const [terms, setTerms] = useState<TermsDraft>(emptyTerms);
  const [key] = useState(newIdempotencyKey);
  const err = (f: string) => (cmd.error?.field === f ? cmd.error.message : undefined);
  const submit = async () => {
    const r = await cmd.run((s) => s.createAgreement(actor, { accountId, reference, name, effectiveFrom, ...termsPayload(terms), idempotencyKey: key }));
    if (r.ok) navigate('/setup/agreement', { id: r.value.id });
  };
  return (
    <Dialog open onClose={onClose} variant="sheet" title="New service agreement"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" pending={cmd.pending} onClick={fire(submit)}>Create agreement</Button></>}>
      <p className="muted">A new agreement starts as a draft. It becomes active when its first service is activated (CMD-008).</p>
      <div className="inline-fields">
        <Field label="Reference" error={err('reference')}>{(a) => <input {...a} className="input" value={reference} onChange={(e) => { setReference(e.target.value); }} placeholder="SA-2026-021" />}</Field>
        <Field label="Starts on" error={err('effectiveFrom')}>{(a) => <input {...a} type="date" className="input" value={effectiveFrom} onChange={(e) => { setEffectiveFrom(e.target.value); }} />}</Field>
      </div>
      <Field label="Name" error={err('name')}>{(a) => <input {...a} className="input" value={name} onChange={(e) => { setName(e.target.value); }} placeholder="Office lunch" />}</Field>
      <TermsFields value={terms} onChange={setTerms} error={err('allowance')} />
      {cmd.error && !['reference', 'effectiveFrom', 'name', 'allowance'].includes(cmd.error.field ?? '') && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
    </Dialog>
  );
}
