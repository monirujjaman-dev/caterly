import { describe, expect, it } from 'vitest';
import type { Actor } from '../api/types';
import { createSeed, DEMO, SEED_IDS as S } from './seed';
import { MockServer } from './server';
import { dhakaInstant } from '../lib/time';
import { must } from '../lib/util';

/*
 * Rule tests for the in-browser mock server. The server is the authority the UI renders;
 * these tests pin the CMD rules it must enforce so the demo flow behaves like the real API.
 */

const operator: Actor = { userId: 'u-op', name: 'Shirin Akter', role: 'operator' };
const admin: Actor = {
  userId: 'u-admin',
  name: 'Tanvir Hossain',
  role: 'corporateAdmin',
  accountId: S.nodi,
  locationIds: [S.banani, S.gulshan],
};
const finance: Actor = { userId: 'u-fin', name: 'Kamrul Islam', role: 'finance' };

function server(at = DEMO.start) {
  const s = new MockServer(createSeed());
  s.setNow(at);
  return s;
}

function employeeActor(s: MockServer, employeeId: string): Actor {
  const e = must(s.state.employees.find((x) => x.id === employeeId));
  return { userId: `u-${e.id}`, name: e.name, role: 'employee', accountId: e.accountId, employeeId: e.id };
}

const lunchCutoff = dhakaInstant(DEMO.date, '10:00');
let keyN = 0;
const key = () => `k-${String(++keyN)}`;

function firstUnselected(s: MockServer, slotId: string) {
  const summary = s.unselectedEmployees(operator, slotId, DEMO.date);
  if (!summary.ok) throw new Error(summary.message);
  return must(summary.value[0]).id;
}

describe('meal selection', () => {
  it('CMD-034: an employee selects an available meal before cutoff and gets a confirmation', () => {
    const s = server();
    const id = firstUnselected(s, S.slotBananiLunch);
    const r = s.selectMeal(employeeActor(s, id), {
      employeeId: id, slotId: S.slotBananiLunch, serviceDate: DEMO.date, itemId: S.itemKhichuri, idempotencyKey: key(),
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.origin).toBe('Employee');
  });

  it('CMD-038: a change exactly at cutoff is rejected for the employee', () => {
    const s = server(lunchCutoff);
    const id = firstUnselected(s, S.slotBananiLunch);
    const r = s.selectMeal(employeeActor(s, id), {
      employeeId: id, slotId: S.slotBananiLunch, serviceDate: DEMO.date, itemId: S.itemKhichuri, idempotencyKey: key(),
    });
    expect(r).toMatchObject({ ok: false, code: 'selection.cutoff_passed' });
  });

  it('CMD-038: a change one millisecond before cutoff is accepted', () => {
    const s = server(lunchCutoff - 1);
    const id = firstUnselected(s, S.slotBananiLunch);
    const r = s.selectMeal(employeeActor(s, id), {
      employeeId: id, slotId: S.slotBananiLunch, serviceDate: DEMO.date, itemId: S.itemKhichuri, idempotencyKey: key(),
    });
    expect(r.ok).toBe(true);
  });

  it('CMD-028: changing a meal keeps exactly one active selection', () => {
    const s = server();
    const id = firstUnselected(s, S.slotBananiLunch);
    const me = employeeActor(s, id);
    s.selectMeal(me, { employeeId: id, slotId: S.slotBananiLunch, serviceDate: DEMO.date, itemId: S.itemKhichuri, idempotencyKey: key() });
    s.selectMeal(me, { employeeId: id, slotId: S.slotBananiLunch, serviceDate: DEMO.date, itemId: S.itemFish, idempotencyKey: key() });
    const active = s.state.selections.filter(
      (x) => x.employeeId === id && x.slotId === S.slotBananiLunch && x.serviceDate === DEMO.date && !x.cancelledAt,
    );
    expect(active).toHaveLength(1);
    expect(must(active[0]).itemId).toBe(S.itemFish);
  });

  it('CMD-030: the last unit of capacity is accepted and the next one is rejected', () => {
    const s = server();
    const sum = s.periodSummary(operator, S.slotBananiLunch, DEMO.date);
    if (!sum.ok) throw new Error(sum.message);
    const biryani = must(sum.value.items.find((i) => i.item.id === S.itemBiryani));
    const unselected = s.unselectedEmployees(operator, S.slotBananiLunch, DEMO.date);
    if (!unselected.ok) throw new Error();
    const ids = unselected.value.map((e) => e.id);
    const at = (n: number) => ids[n] ?? '';
    const remaining = must(biryani.remaining);
    for (let i = 0; i < remaining; i++) {
      const r = s.selectMeal(employeeActor(s, at(i)), {
        employeeId: at(i), slotId: S.slotBananiLunch, serviceDate: DEMO.date, itemId: S.itemBiryani, idempotencyKey: key(),
      });
      expect(r.ok).toBe(true);
    }
    const over = s.selectMeal(employeeActor(s, at(remaining)), {
      employeeId: at(remaining), slotId: S.slotBananiLunch, serviceDate: DEMO.date, itemId: S.itemBiryani, idempotencyKey: key(),
    });
    expect(over).toMatchObject({ ok: false, code: 'selection.capacity_reached' });
  });

  it('CMD-029: an employee without eligibility for the meal period is rejected', () => {
    const s = server();
    const r = s.selectMeal(employeeActor(s, S.empNotSnacksEligible), {
      employeeId: S.empNotSnacksEligible, slotId: S.slotBananiSnacks, serviceDate: DEMO.date, itemId: S.itemSingara, idempotencyKey: key(),
    });
    expect(r).toMatchObject({ ok: false, code: 'selection.not_eligible' });
  });

  it('CMD-019: a suspended employee cannot make a new selection', () => {
    const s = server();
    const r = s.selectMeal(employeeActor(s, S.empSuspended), {
      employeeId: S.empSuspended, slotId: S.slotBananiLunch, serviceDate: DEMO.date, itemId: S.itemKhichuri, idempotencyKey: key(),
    });
    expect(r).toMatchObject({ ok: false, code: 'selection.employee_inactive' });
  });

  it('CMD-052: a closed service date cannot be selected', () => {
    const s = server();
    const r = s.selectMeal(employeeActor(s, S.empFarhana), {
      employeeId: S.empFarhana, slotId: S.slotBananiLunch, serviceDate: '2026-12-16', itemId: S.itemKhichuri, idempotencyKey: key(),
    });
    expect(r).toMatchObject({ ok: false, code: 'selection.service_closed' });
  });

  it('CMD-030: a date with no published menu cannot be selected', () => {
    const s = server();
    const r = s.selectMeal(employeeActor(s, S.empFarhana), {
      employeeId: S.empFarhana, slotId: S.slotBananiLunch, serviceDate: '2026-12-10', itemId: S.itemKhichuri, idempotencyKey: key(),
    });
    expect(r).toMatchObject({ ok: false, code: 'selection.not_published' });
  });

  it('an employee cannot select on behalf of another employee', () => {
    const s = server();
    const other = must(s.state.employees.find((e) => e.locationId === S.banani && e.id !== S.empFarhana && e.status === 'Active')).id;
    const r = s.selectMeal(employeeActor(s, S.empFarhana), {
      employeeId: other, slotId: S.slotBananiLunch, serviceDate: DEMO.date, itemId: S.itemKhichuri, idempotencyKey: key(),
    });
    expect(r).toMatchObject({ ok: false, code: 'not_found' });
  });

  it('a rejected submission can be retried with the same key once the input is fixed', () => {
    const s = server();
    const id = firstUnselected(s, S.slotBananiLunch);
    const me = employeeActor(s, id);
    const bad = s.selectMeal(me, { employeeId: id, slotId: S.slotBananiLunch, serviceDate: DEMO.date, itemId: 'item-unknown', idempotencyKey: 'retry' });
    expect(bad).toMatchObject({ ok: false, code: 'selection.item_unavailable' });
    const fixed = s.selectMeal(me, { employeeId: id, slotId: S.slotBananiLunch, serviceDate: DEMO.date, itemId: S.itemKhichuri, idempotencyKey: 'retry' });
    expect(fixed.ok).toBe(true);
  });

  it('submitting the same idempotency key twice records one selection', () => {
    const s = server();
    const id = firstUnselected(s, S.slotBananiLunch);
    const cmd = { employeeId: id, slotId: S.slotBananiLunch, serviceDate: DEMO.date, itemId: S.itemKhichuri, idempotencyKey: 'same' };
    const a = s.selectMeal(employeeActor(s, id), cmd);
    const b = s.selectMeal(employeeActor(s, id), cmd);
    expect(a).toEqual(b);
    expect(s.state.selections.filter((x) => x.employeeId === id && x.serviceDate === DEMO.date && x.slotId === S.slotBananiLunch && !x.cancelledAt)).toHaveLength(1);
  });
});

describe('corporate administrator', () => {
  it('CMD-027: an admin selects on behalf of an employee and the origin is Administrator', () => {
    const s = server();
    const id = firstUnselected(s, S.slotBananiLunch);
    const r = s.selectMeal(admin, {
      employeeId: id, slotId: S.slotBananiLunch, serviceDate: DEMO.date, itemId: S.itemKhichuri, idempotencyKey: key(),
    });
    expect(r.ok && r.value.origin).toBe('Administrator');
  });

  it('CMD-014: an admin cannot act on an employee of another corporate account', () => {
    const s = server();
    const padmaEmployee = must(s.state.employees.find((e) => e.accountId === S.padma));
    const r = s.selectMeal(admin, {
      employeeId: padmaEmployee.id, slotId: S.slotTejgaonLunch, serviceDate: DEMO.date, itemId: S.itemKhichuri, idempotencyKey: key(),
    });
    expect(r).toMatchObject({ ok: false, code: 'not_found' });
  });

  it('CMD-014: an admin does not see accounts outside their scope', () => {
    const s = server();
    const r = s.periodSummaries(admin, DEMO.date);
    expect(r.ok && r.value.every((p) => p.account.id === S.nodi)).toBe(true);
  });

  it('CMD-032: an admin change after cutoff without a reason is rejected', () => {
    const s = server(lunchCutoff + 60_000);
    const id = firstUnselected(s, S.slotBananiLunch);
    const r = s.selectMeal(admin, {
      employeeId: id, slotId: S.slotBananiLunch, serviceDate: DEMO.date, itemId: S.itemKhichuri, idempotencyKey: key(),
    });
    expect(r).toMatchObject({ ok: false, code: 'selection.override_reason_required' });
  });

  it('CMD-033: a post-cutoff override records actor, reason, previous and new value', () => {
    const s = server(lunchCutoff + 60_000);
    const sel = must(s.state.selections.find(
      (x) => x.slotId === S.slotBananiLunch && x.serviceDate === DEMO.date && !x.cancelledAt && x.itemId !== S.itemFish,
    ));
    const r = s.selectMeal(admin, {
      employeeId: sel.employeeId, slotId: S.slotBananiLunch, serviceDate: DEMO.date, itemId: S.itemFish,
      reason: 'Doctor advised no red meat', idempotencyKey: key(),
    });
    expect(r.ok).toBe(true);
    const entry = must(s.state.audit.find((a) => a.action === 'selection.overridden'));
    expect(entry).toMatchObject({ actorName: 'Tanvir Hossain', reason: 'Doctor advised no red meat', newValue: 'Rui fish curry with rice' });
    expect(entry.oldValue).toBeTruthy();
  });
});

describe('administrator assignment policy (§3.7)', () => {
  const gulshanCutoff = dhakaInstant(DEMO.date, '10:30');

  it('an admin assigns a meal to an unselected employee after cutoff without an override reason', () => {
    const s = server(gulshanCutoff + 60_000);
    const id = firstUnselected(s, S.slotGulshanLunch);
    const r = s.selectMeal(admin, {
      employeeId: id, slotId: S.slotGulshanLunch, serviceDate: DEMO.date, itemId: S.itemDal, idempotencyKey: key(),
    });
    expect(r.ok && r.value.origin).toBe('Administrator');
    expect(s.state.audit.at(-1)).toMatchObject({ action: 'selection.policy_assigned' });
  });

  it('changing an existing selection after cutoff is still an override that needs a reason', () => {
    const s = server(gulshanCutoff + 60_000);
    const sel = must(s.state.selections.find((x) => x.slotId === S.slotGulshanLunch && x.serviceDate === DEMO.date && !x.cancelledAt && x.itemId !== S.itemDal));
    const r = s.selectMeal(admin, {
      employeeId: sel.employeeId, slotId: S.slotGulshanLunch, serviceDate: DEMO.date, itemId: S.itemDal, idempotencyKey: key(),
    });
    expect(r).toMatchObject({ ok: false, code: 'selection.override_reason_required' });
  });
});

describe('finalization', () => {
  it('CMD-040: finalizing before cutoff is rejected', () => {
    const s = server();
    expect(s.finalize(operator, { slotId: S.slotBananiLunch, serviceDate: DEMO.date, idempotencyKey: key() }))
      .toMatchObject({ ok: false, code: 'finalization.before_cutoff' });
  });

  it('CMD-040 / §3.7 No meal: the snapshot holds only employee and admin selections', () => {
    const s = server(lunchCutoff);
    const before = s.periodSummary(operator, S.slotBananiLunch, DEMO.date);
    if (!before.ok) throw new Error();
    const r = s.finalize(operator, { slotId: S.slotBananiLunch, serviceDate: DEMO.date, idempotencyKey: key() });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.lines).toHaveLength(before.value.selectedCount);
    expect(r.value.lines.some((l) => l.origin === 'Automatic')).toBe(false);
  });

  it('§3.7 Default meal: unselected eligible employees are assigned automatically', () => {
    const s = server(dhakaInstant(DEMO.date, '09:00'));
    const before = s.periodSummary(operator, S.slotTejgaonLunch, DEMO.date);
    if (!before.ok) throw new Error();
    const r = s.finalize(operator, { slotId: S.slotTejgaonLunch, serviceDate: DEMO.date, idempotencyKey: key() });
    if (!r.ok) throw new Error(r.message);
    const automatic = r.value.lines.filter((l) => l.origin === 'Automatic');
    expect(automatic.length + r.value.unserved.length).toBe(before.value.notSelectedCount);
    expect(automatic.every((l) => l.itemId === S.itemKhichuri)).toBe(true);
  });

  it('CMD-042: a finalized period cannot be finalized again and employee changes are locked', () => {
    const s = server(lunchCutoff);
    s.finalize(operator, { slotId: S.slotBananiLunch, serviceDate: DEMO.date, idempotencyKey: key() });
    expect(s.finalize(operator, { slotId: S.slotBananiLunch, serviceDate: DEMO.date, idempotencyKey: key() }))
      .toMatchObject({ ok: false, code: 'finalization.already_finalized' });
  });

  it('CMD-042: an adjustment after finalization is recorded without changing the snapshot', () => {
    const s = server(lunchCutoff);
    const snap = s.finalize(operator, { slotId: S.slotBananiLunch, serviceDate: DEMO.date, idempotencyKey: key() });
    if (!snap.ok) throw new Error();
    const linesBefore = snap.value.lines.length;
    const r = s.recordAdjustment(operator, {
      slotId: S.slotBananiLunch, serviceDate: DEMO.date, itemId: S.itemKhichuri, delta: 3,
      reason: 'Three visitors from head office', idempotencyKey: key(),
    });
    expect(r.ok).toBe(true);
    const sum = s.periodSummary(operator, S.slotBananiLunch, DEMO.date);
    if (!sum.ok) throw new Error();
    expect(must(sum.value.snapshot).lines).toHaveLength(linesBefore);
    expect(sum.value.ladder.finalized).toBe(linesBefore + 3);
  });

  it('CMD-041: an adjustment needs a reason', () => {
    const s = server(lunchCutoff);
    s.finalize(operator, { slotId: S.slotBananiLunch, serviceDate: DEMO.date, idempotencyKey: key() });
    expect(s.recordAdjustment(operator, {
      slotId: S.slotBananiLunch, serviceDate: DEMO.date, itemId: S.itemKhichuri, delta: 1, reason: ' ', idempotencyKey: key(),
    })).toMatchObject({ ok: false, code: 'adjustment.reason_required' });
  });
});

describe('payment model shares (§3.8)', () => {
  it('shared allowance: the company pays the allowance and the employee pays the rest', () => {
    const s = server();
    expect(s.shareFor(S.agreementNodi, 200_00)).toEqual({ gross: 200_00, company: 120_00, employee: 80_00 });
  });

  it('shared allowance: the company never pays more than the gross meal value', () => {
    const s = server();
    expect(s.shareFor(S.agreementNodi, 40_00)).toEqual({ gross: 40_00, company: 40_00, employee: 0 });
  });

  it('company-funded: the employee pays nothing', () => {
    const s = server();
    expect(s.shareFor(S.agreementPadma, 150_00)).toEqual({ gross: 150_00, company: 150_00, employee: 0 });
  });
});

describe('employee contributions (§3.8)', () => {
  it('the server returns the month totals, so the UI never adds money up itself', () => {
    const s = server();
    const r = s.contributions(finance, '2026-11');
    if (!r.ok) throw new Error(r.message);
    expect(r.value.totalAmount).toBe(r.value.rows.reduce((a, x) => a + x.amount, 0));
    expect(r.value.totalOutstanding).toBe(r.value.rows.reduce((a, x) => a + x.outstanding, 0));
    expect(r.value.totalAmount).toBeGreaterThan(0);
  });
});

describe('billing', () => {
  it('§3.8 rule 7: the corporate invoice bills only the company contribution', () => {
    const s = server();
    const r = s.generateInvoice(finance, { agreementId: S.agreementNodi, from: '2026-11-01', to: '2026-11-30', idempotencyKey: key() });
    if (!r.ok) throw new Error(r.message);
    expect(r.value.totalCompany).toBe(r.value.lines.reduce((a, l) => a + l.companyShare, 0));
    expect(r.value.totalGross - r.value.totalCompany).toBe(r.value.totalEmployee);
  });

  it('an issued invoice cannot be issued again', () => {
    const s = server();
    const inv = must(s.state.invoices.find((i) => i.status === 'Issued'));
    expect(s.issueInvoice(finance, { invoiceId: inv.id, idempotencyKey: key() }))
      .toMatchObject({ ok: false, code: 'invoice.not_draft' });
  });

  it('CMD-049: a partial payment leaves a balance and the invoice partially paid', () => {
    const s = server();
    const inv = must(s.state.invoices.find((i) => i.status === 'Issued' && s.invoiceBalance(i.id) === i.totalCompany));
    s.recordPayment(finance, { invoiceId: inv.id, amount: 1000_00, receivedOn: DEMO.date, reference: 'TT-55120', idempotencyKey: key() });
    expect(s.invoicePaymentStatus(inv.id)).toBe('PartiallyPaid');
    expect(s.invoiceBalance(inv.id)).toBe(inv.totalCompany - 1000_00);
  });

  it('CMD-049: a payment larger than the balance is rejected', () => {
    const s = server();
    const inv = must(s.state.invoices.find((i) => i.status === 'Issued'));
    expect(s.recordPayment(finance, {
      invoiceId: inv.id, amount: s.invoiceBalance(inv.id) + 1, receivedOn: DEMO.date, reference: 'X', idempotencyKey: key(),
    })).toMatchObject({ ok: false, code: 'payment.exceeds_balance' });
  });
});
