import { useState } from 'react';
import type { EmploymentStatus, MealPeriod } from '../../api/types';
import type { EmployeeRow } from '../../mock/server';
import { newIdempotencyKey } from '../../api/client';
import { useCommand, useNow, useQuery } from '../../api/hooks';
import { setQuery, useRoute } from '../../app/router';
import { useActor } from '../../app/session';
import { dhakaDate } from '../../lib/time';
import { formatDate, formatDateTime, MEAL_PERIOD_LABEL } from '../../lib/format';
import { Button, Dialog, EmptyState, ErrorState, Field, InlineAlert, PageHeader, Pagination, Skeleton } from '../../ui/primitives';
import { useToast } from '../../ui/toast';
import { EmploymentBadge, OriginBadge } from '../../ui/status';
import { fire, must } from '../../lib/util';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';

const PAGE_SIZE = 15;

export function Employees() {
  const actor = useActor();
  const { query } = useRoute();
  const q = query.get('q') ?? '';
  const loc = query.get('loc') ?? '';
  const status = (query.get('status') ?? '') as EmploymentStatus | '';
  const page = Number(query.get('page') ?? '1');
  const openId = query.get('employee');
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [search, setSearch] = useState(q);
  const list = useQuery((s) => s.listEmployees(actor, { query: q, locationId: loc, status, page, pageSize: PAGE_SIZE }), [q, loc, status, page]);
  const account = useQuery((s) => ({ ok: true as const, value: must(s.state.accounts.find((a) => a.id === actor.accountId)) }), [actor.accountId]);
  const locations = account.status === 'success' ? account.data.locations.filter((l) => actor.locationIds?.includes(l.id)) : [];

  return (
    <div className="page">
      <PageHeader
        title="Employees"
        meta="Employees at your permitted locations. Each has an individual login."
        actions={
          <>
            <Button icon="upload" onClick={() => { setImportOpen(true); }}>Import</Button>
            <Button variant="primary" icon="plus" onClick={() => { setAddOpen(true); }}>Add employee</Button>
          </>
        }
      />
      <form className="filters" role="search" onSubmit={(e) => { e.preventDefault(); setQuery('q', search || undefined); setQuery('page', undefined); }}>
        <Field label="Search">
          {(a) => <Input {...a} type="search" value={search} onChange={(e) => { setSearch(e.target.value); }} placeholder="Name, employee ID or phone" />}
        </Field>
        <Field label="Location">
          {(a) => (
            <NativeSelect {...a} value={loc} onChange={(e) => { setQuery('loc', e.target.value || undefined); setQuery('page', undefined); }}>
              <option value="">All your locations</option>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </NativeSelect>
          )}
        </Field>
        <Field label="Status">
          {(a) => (
            <NativeSelect {...a} value={status} onChange={(e) => { setQuery('status', e.target.value || undefined); setQuery('page', undefined); }}>
              <option value="">Any status</option>
              <option value="Active">Active</option>
              <option value="Suspended">Suspended</option>
              <option value="Inactive">Inactive</option>
            </NativeSelect>
          )}
        </Field>
        <Button type="submit" icon="search">Search</Button>
      </form>

      {list.status === 'loading' && <Skeleton lines={8} label="Loading employees" />}
      {list.status === 'error' && <ErrorState message={list.message} code={list.code} onRetry={list.retry} />}
      {list.status === 'success' && list.data.total === 0 && (
        <EmptyState icon="users" title={q || loc || status ? 'No employees match' : 'No employees yet'} action={<Button variant="primary" icon="plus" onClick={() => { setAddOpen(true); }}>Add employee</Button>}>
          {q || loc || status ? 'Clear the filters or try another search.' : 'Add employees one by one or import a file.'}
        </EmptyState>
      )}
      {list.status === 'success' && list.data.total > 0 && (
        <>
          <div className="table-wrap">
            <table className="table table--rows table--stack">
              <thead>
                <tr>
                  <th scope="col">Employee</th>
                  <th scope="col">Employee ID</th>
                  <th scope="col">Location</th>
                  <th scope="col">Department</th>
                  <th scope="col">Eligible for</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {list.data.rows.map((e) => (
                  <tr key={e.id}>
                    <th scope="row">
                      <button type="button" className="row-link" onClick={() => { setQuery('employee', e.id); }}>{e.name}</button>
                      <span className="t-sub num">{e.phone}</span>
                    </th>
                    <td className="num" data-label="Employee ID">{e.code}</td>
                    <td data-label="Location">{e.locationName}</td>
                    <td data-label="Department">{e.departmentName ?? <span className="muted">None</span>}</td>
                    <td data-label="Eligible for">{e.eligibility.flatMap((x) => x.mealPeriods).map((m) => MEAL_PERIOD_LABEL[m]).join(', ') || <span className="muted">Nothing</span>}</td>
                    <td data-label="Status"><EmploymentBadge status={e.status} />{e.status !== 'Active' && <span className="t-sub num">from {formatDate(e.statusEffectiveFrom)}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageSize={PAGE_SIZE} total={list.data.total} onPage={(n) => { setQuery('page', String(n)); }} />
        </>
      )}
      <AddEmployeeDialog open={addOpen} onClose={() => { setAddOpen(false); }} locations={locations} departments={account.status === 'success' ? account.data.departments : []} />
      {importOpen && <ImportDialog onClose={() => { setImportOpen(false); }} />}
      {openId && <EmployeeSheet id={openId} onClose={() => { setQuery('employee', undefined); }} />}
    </div>
  );
}

function periodsAt(locationId: string) {
  return (s: import('../../mock/server').MockServer) => ({
    ok: true as const,
    value: s.state.slots.filter((x) => x.locationId === locationId).map((x) => ({ serviceId: x.serviceId, mealPeriod: x.mealPeriod })),
  });
}

function AddEmployeeDialog({ open, onClose, locations, departments }: { open: boolean; onClose: () => void; locations: { id: string; name: string }[]; departments: { id: string; name: string }[] }) {
  const actor = useActor();
  const cmd = useCommand();
  const toast = useToast();
  const now = useNow();
  const [form, setForm] = useState({ code: '', name: '', phone: '', departmentId: '', locationId: locations[0]?.id ?? '' });
  const locationId = form.locationId || locations[0]?.id || '';
  const periods = useQuery(periodsAt(locationId), [locationId]);
  const [meals, setMeals] = useState<MealPeriod[] | null>(null);
  const available = periods.status === 'success' ? periods.data : [];
  const chosen = meals ?? available.map((p) => p.mealPeriod);
  const [key, setKey] = useState(newIdempotencyKey);
  const err = (f: string) => (cmd.error?.field === f ? cmd.error.message : undefined);
  const submit = async () => {
    const today = dhakaDate(now);
    const serviceId = available[0]?.serviceId;
    const r = await cmd.run((s) => s.addEmployee(actor, {
      ...form, locationId, idempotencyKey: key,
      eligibility: serviceId && chosen.length ? [{ serviceId, mealPeriods: chosen, from: today }] : [],
    }));
    if (r.ok) {
      toast(`${r.value.name} added. Eligible from today.`);
      setForm({ code: '', name: '', phone: '', departmentId: '', locationId });
      setMeals(null);
      setKey(newIdempotencyKey());
      onClose();
    }
  };
  return (
    <Dialog open={open} onClose={onClose} variant="sheet" title="Add employee"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" pending={cmd.pending} onClick={fire(submit)}>Add employee</Button></>}>
      <Field label="Employee ID" hint="Your company's own ID, for example NS-0190." error={err('code')}>
        {(a) => <Input {...a} className="max-w-56" value={form.code} onChange={(e) => { setForm({ ...form, code: e.target.value }); }} autoComplete="off" />}
      </Field>
      <Field label="Full name" error={err('name')}>
        {(a) => <Input {...a} value={form.name} onChange={(e) => { setForm({ ...form, name: e.target.value }); }} autoComplete="off" />}
      </Field>
      <Field label="Mobile number" hint="Used to sign in. 11 digits, starting with 01." error={err('phone')}>
        {(a) => <Input {...a} className="max-w-56 num" inputMode="tel" value={form.phone} onChange={(e) => { setForm({ ...form, phone: e.target.value }); }} autoComplete="off" />}
      </Field>
      <Field label="Location" error={err('locationId')}>
        {(a) => (
          <NativeSelect {...a} value={locationId} onChange={(e) => { setForm({ ...form, locationId: e.target.value }); setMeals(null); }}>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </NativeSelect>
        )}
      </Field>
      <Field label="Department" optional>
        {(a) => (
          <NativeSelect {...a} value={form.departmentId} onChange={(e) => { setForm({ ...form, departmentId: e.target.value }); }}>
            <option value="">None</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </NativeSelect>
        )}
      </Field>
      <fieldset className="checks">
        <legend className="field__label">Eligible for</legend>
        {available.map((p) => (
          <label key={p.mealPeriod} className="check">
            <input type="checkbox" checked={chosen.includes(p.mealPeriod)} onChange={(e) => { setMeals(e.target.checked ? [...chosen, p.mealPeriod] : chosen.filter((m) => m !== p.mealPeriod)); }} />
            {MEAL_PERIOD_LABEL[p.mealPeriod]}
          </label>
        ))}
        <p className="field__hint">Eligibility starts today. You can limit dates later.</p>
      </fieldset>
      {cmd.error && !cmd.error.field && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
    </Dialog>
  );
}

const SAMPLE = `code,name,phone,location,department
NS-0301,Mahbub Alam,01711000301,Banani HQ,Engineering
NS-0302,Shapla Rahman,01811000302,Gulshan Annex,Sales`;

function ImportDialog({ onClose }: { onClose: () => void }) {
  const actor = useActor();
  const cmd = useCommand();
  const toast = useToast();
  const [text, setText] = useState(SAMPLE);
  const [result, setResult] = useState<{ created: number; errors: { row: number; message: string }[] } | null>(null);
  const [key, setKey] = useState(newIdempotencyKey);
  const parse = () => {
    const lines = text.trim().split(/\r?\n/).filter(Boolean);
    const [header, ...rest] = lines;
    const cols = (header ?? '').split(',').map((c) => c.trim().toLowerCase());
    return rest.map((l) => {
      const v = l.split(',').map((x) => x.trim());
      const get = (k: string) => v[cols.indexOf(k)] ?? '';
      return { code: get('code'), name: get('name'), phone: get('phone'), location: get('location'), department: get('department') };
    });
  };
  const rows = parse();
  const submit = async () => {
    const r = await cmd.run((s) => s.importEmployees(actor, { rows, idempotencyKey: key }));
    setKey(newIdempotencyKey());
    if (r.ok) {
      setResult(r.value);
      if (r.value.created) {
        toast(`${String(r.value.created)} employees imported.`);
        onClose();
      }
    }
  };
  return (
    <Dialog open onClose={onClose} title="Import employees"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon="upload" pending={cmd.pending} onClick={fire(submit)} disabled={rows.length === 0}>Import {rows.length} employees</Button></>}>
      <p className="muted">Paste CSV with the columns code, name, phone, location and department. Nothing is imported if any row has a problem.</p>
      <Field label="Employee rows" hint={`${String(rows.length)} rows found.`}>
        {(a) => <Textarea {...a} className="font-mono text-sm" rows={7} value={text} onChange={(e) => { setText(e.target.value); setResult(null); }} spellCheck={false} />}
      </Field>
      {result && result.errors.length > 0 && (
        <InlineAlert tone="danger" title={`Fix ${String(result.errors.length)} ${result.errors.length === 1 ? 'row' : 'rows'}, then import again`}>
          <ul className="error-list">{result.errors.map((e) => <li key={`${String(e.row)}-${e.message}`}>{e.row ? `Row ${String(e.row)}: ` : ''}{e.message}</li>)}</ul>
        </InlineAlert>
      )}
      {cmd.error && <InlineAlert tone="danger">{cmd.error.message}</InlineAlert>}
    </Dialog>
  );
}

function EmployeeSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const actor = useActor();
  const now = useNow();
  const today = dhakaDate(now);
  const emp = useQuery((s) => s.getEmployee(actor, id), [id]);
  const history = useQuery((s) => s.employeeHistory(actor, id), [id]);
  const title = emp.status === 'success' ? emp.data.name : 'Employee';
  return (
    <Dialog open onClose={onClose} variant="sheet" title={title}>
      {emp.status === 'loading' && <Skeleton lines={6} label="Loading employee" />}
      {emp.status === 'error' && <ErrorState message={emp.message} code={emp.code} />}
      {emp.status === 'success' && (
        <>
          <dl className="dl dl--grid">
            <div><dt>Employee ID</dt><dd className="num">{emp.data.code}</dd></div>
            <div><dt>Mobile</dt><dd className="num">{emp.data.phone}</dd></div>
            <div><dt>Location</dt><dd>{emp.data.locationName}</dd></div>
            <div><dt>Department</dt><dd>{emp.data.departmentName ?? 'None'}</dd></div>
            <div><dt>Status</dt><dd><EmploymentBadge status={emp.data.status} /> <span className="t-sub num">from {formatDate(emp.data.statusEffectiveFrom)}</span></dd></div>
          </dl>
          <EligibilityEditor employee={emp.data} />
          <StatusEditor employee={emp.data} today={today} />
          <section className="subsection" aria-labelledby="eh-title">
            <h3 id="eh-title" className="subsection__title">Recent selections</h3>
            {history.status === 'success' && history.data.length === 0 && <p className="muted">No selections yet.</p>}
            {history.status === 'success' && history.data.length > 0 && (
              <ul className="timeline" role="list">
                {history.data.slice(0, 8).map((h) => (
                  <li key={h.id}>
                    <span className="t-strong">{formatDate(h.serviceDate)} · {MEAL_PERIOD_LABEL[h.mealPeriod]}: {h.itemName}</span>
                    <span><OriginBadge origin={h.origin} /> {h.cancelledAt && <span className="muted">{h.cancelReason === 'Changed' ? 'Changed' : 'Cancelled'}</span>}</span>
                    <span className="t-sub num">{h.actorName} · {formatDateTime(h.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </Dialog>
  );
}

function EligibilityEditor({ employee }: { employee: EmployeeRow }) {
  const actor = useActor();
  const cmd = useCommand();
  const periods = useQuery(periodsAt(employee.locationId), [employee.locationId]);
  const current = employee.eligibility[0];
  const [meals, setMeals] = useState<MealPeriod[]>(current?.mealPeriods ?? []);
  const [from, setFrom] = useState(current?.from ?? '');
  const [to, setTo] = useState(current?.to ?? '');
  const [saved, setSaved] = useState(false);
  const [key, setKey] = useState(newIdempotencyKey);
  const available = periods.status === 'success' ? periods.data : [];
  const save = async () => {
    const serviceId = available[0]?.serviceId ?? current?.serviceId;
    const r = await cmd.run((s) => s.updateEligibility(actor, {
      employeeId: employee.id, idempotencyKey: key,
      eligibility: serviceId && meals.length ? [{ serviceId, mealPeriods: meals, from, to: to || undefined }] : [],
    }));
    setKey(newIdempotencyKey());
    setSaved(r.ok);
  };
  return (
    <section className="subsection" aria-labelledby="el-title">
      <h3 id="el-title" className="subsection__title">Eligibility</h3>
      <fieldset className="checks">
        <legend className="visually-hidden">Meal periods</legend>
        {available.map((p) => (
          <label key={p.mealPeriod} className="check">
            <input type="checkbox" checked={meals.includes(p.mealPeriod)} onChange={(e) => { setSaved(false); setMeals(e.target.checked ? [...meals, p.mealPeriod] : meals.filter((m) => m !== p.mealPeriod)); }} />
            {MEAL_PERIOD_LABEL[p.mealPeriod]}
          </label>
        ))}
      </fieldset>
      <div className="inline-fields">
        <Field label="From">{(a) => <Input {...a} type="date" value={from} onChange={(e) => { setSaved(false); setFrom(e.target.value); }} />}</Field>
        <Field label="Until" optional error={cmd.error?.field === 'to' ? cmd.error.message : undefined}>{(a) => <Input {...a} type="date" value={to} onChange={(e) => { setSaved(false); setTo(e.target.value); }} />}</Field>
      </div>
      <div className="row-actions" aria-live="polite">
        <Button pending={cmd.pending} onClick={fire(save)}>Save eligibility</Button>
        {saved && <span className="saved-note">Saved. Recorded in the audit log.</span>}
      </div>
    </section>
  );
}

function StatusEditor({ employee, today }: { employee: EmployeeRow; today: string }) {
  const actor = useActor();
  const cmd = useCommand();
  const [status, setStatus] = useState<EmploymentStatus>(employee.status);
  const [from, setFrom] = useState(today);
  const [reason, setReason] = useState('');
  const [saved, setSaved] = useState(false);
  const [key, setKey] = useState(newIdempotencyKey);
  const save = async () => {
    const r = await cmd.run((s) => s.changeStatus(actor, { employeeId: employee.id, status, effectiveFrom: from, reason, idempotencyKey: key }));
    setKey(newIdempotencyKey());
    setSaved(r.ok);
  };
  return (
    <section className="subsection" aria-labelledby="st-title">
      <h3 id="st-title" className="subsection__title">Employment status</h3>
      <p className="muted">Inactive and suspended employees cannot make new selections from the effective date. Their history stays.</p>
      <div className="inline-fields">
        <Field label="Status">
          {(a) => (
            <NativeSelect {...a} value={status} onChange={(e) => { setSaved(false); setStatus(e.target.value as EmploymentStatus); }}>
              <option value="Active">Active</option><option value="Suspended">Suspended</option><option value="Inactive">Inactive</option>
            </NativeSelect>
          )}
        </Field>
        <Field label="Effective from" error={cmd.error?.field === 'effectiveFrom' ? cmd.error.message : undefined}>
          {(a) => <Input {...a} type="date" value={from} min={today} onChange={(e) => { setFrom(e.target.value); }} />}
        </Field>
      </div>
      {status !== 'Active' && (
        <Field label="Reason" error={cmd.error?.field === 'reason' ? cmd.error.message : undefined}>
          {(a) => <Input {...a} value={reason} onChange={(e) => { setReason(e.target.value); }} />}
        </Field>
      )}
      <div className="row-actions" aria-live="polite">
        <Button pending={cmd.pending} onClick={fire(save)} disabled={status === employee.status && from === employee.statusEffectiveFrom}>Save status</Button>
        {saved && <span className="saved-note">Saved.</span>}
      </div>
    </section>
  );
}
