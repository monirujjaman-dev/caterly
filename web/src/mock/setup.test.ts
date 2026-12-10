import { describe, expect, it } from 'vitest';
import type { Actor } from '../api/types';
import { dhakaInstant } from '../lib/time';
import { createSeed, DEMO, PERSONAS, SEED_IDS as S } from './seed';
import { MockServer } from './server';

/*
 * Catering admin: corporate accounts, effective-dated agreement terms and service rules,
 * activation readiness, closed dates, suspensions, users and roles.
 */

const admin: Actor = PERSONAS.cateringAdmin;
const operator: Actor = PERSONAS.operator;
let n = 0;
const key = () => `setup-${String(++n)}`;

function server() {
  const s = new MockServer(createSeed());
  s.setNow(DEMO.start);
  return s;
}

describe('effective-dated agreement terms (CMD-009, §3.8 rule 5)', () => {
  it('a terms change that starts today or earlier is rejected', () => {
    const s = server();
    const r = s.changeTerms(admin, {
      agreementId: S.agreementNodi, effectiveFrom: DEMO.date, paymentModel: 'SharedAllowance',
      allowance: { kind: 'fixed', amount: 100_00 }, billingFrequency: 'Monthly', billingBasis: 'FinalizedQuantity',
      reason: 'Renewal', idempotencyKey: key(),
    });
    expect(r).toMatchObject({ ok: false, code: 'terms.not_prospective' });
  });

  it('new terms apply from their effective date and earlier dates keep the old terms', () => {
    const s = server();
    const r = s.changeTerms(admin, {
      agreementId: S.agreementNodi, effectiveFrom: '2026-12-01', paymentModel: 'SharedAllowance',
      allowance: { kind: 'fixed', amount: 100_00 }, billingFrequency: 'Monthly', billingBasis: 'FinalizedQuantity',
      reason: 'Allowance reduced in the 2027 renewal', idempotencyKey: key(),
    });
    expect(r.ok).toBe(true);
    expect(s.shareFor(S.agreementNodi, 200_00, '2026-11-30').company).toBe(120_00);
    expect(s.shareFor(S.agreementNodi, 200_00, '2026-12-01').company).toBe(100_00);
  });

  it('finalized snapshots keep the shares they were created with', () => {
    const s = server();
    const before = s.state.snapshots.find((x) => x.slotId === S.slotBananiLunch && x.serviceDate === '2026-11-26');
    const line = before?.lines[0];
    s.changeTerms(admin, {
      agreementId: S.agreementNodi, effectiveFrom: '2026-12-01', paymentModel: 'CompanyFunded',
      billingFrequency: 'Monthly', billingBasis: 'FinalizedQuantity', reason: 'Fully subsidised from December', idempotencyKey: key(),
    });
    const after = s.state.snapshots.find((x) => x.id === before?.id)?.lines[0];
    expect(after).toEqual(line);
  });

  it('a terms change needs a reason and is audited with the previous and new terms', () => {
    const s = server();
    const noReason = s.changeTerms(admin, {
      agreementId: S.agreementNodi, effectiveFrom: '2026-12-01', paymentModel: 'CompanyFunded',
      billingFrequency: 'Monthly', billingBasis: 'FinalizedQuantity', reason: ' ', idempotencyKey: key(),
    });
    expect(noReason).toMatchObject({ ok: false, code: 'terms.reason_required' });
    s.changeTerms(admin, {
      agreementId: S.agreementNodi, effectiveFrom: '2026-12-01', paymentModel: 'CompanyFunded',
      billingFrequency: 'Monthly', billingBasis: 'FinalizedQuantity', reason: 'Fully subsidised', idempotencyKey: key(),
    });
    const entry = s.state.audit.at(-1);
    expect(entry).toMatchObject({ action: 'agreement.terms_changed', reason: 'Fully subsidised' });
    expect(entry?.oldValue).toMatch(/Shared allowance/);
    expect(entry?.newValue).toMatch(/Company-funded/);
  });

  it('only a catering admin can change terms', () => {
    const s = server();
    expect(s.changeTerms(operator, {
      agreementId: S.agreementNodi, effectiveFrom: '2026-12-01', paymentModel: 'CompanyFunded',
      billingFrequency: 'Monthly', billingBasis: 'FinalizedQuantity', reason: 'x', idempotencyKey: key(),
    })).toMatchObject({ ok: false, code: 'forbidden' });
  });
});

describe('effective-dated service rules (CMD-007, CMD-009, CMD-036)', () => {
  it('a cutoff change applies from its effective date only', () => {
    const s = server();
    const r = s.changeServiceRules(admin, {
      serviceId: S.svcBanani, effectiveFrom: '2026-12-01', operatingDays: [0, 1, 2, 3, 4], noSelectionPolicy: 'NoMeal',
      cutoffs: { [S.slotBananiLunch]: { dayOffset: 0, time: '11:00' } }, reason: 'Kitchen moved closer', idempotencyKey: key(),
    });
    expect(r.ok).toBe(true);
    const slot = s.state.slots.find((x) => x.id === S.slotBananiLunch);
    if (!slot) throw new Error('slot');
    expect(s.cutoffAt(slot, '2026-11-30')).toBe(dhakaInstant('2026-11-30', '10:00'));
    expect(s.cutoffAt(slot, '2026-12-01')).toBe(dhakaInstant('2026-12-01', '11:00'));
  });

  it('a no-selection policy change does not affect dates before it', () => {
    const s = server();
    s.changeServiceRules(admin, {
      serviceId: S.svcBanani, effectiveFrom: '2026-12-01', operatingDays: [0, 1, 2, 3, 4], noSelectionPolicy: 'DefaultMeal',
      defaultItemId: S.itemKhichuri, cutoffs: {}, reason: 'Company asked for a default meal', idempotencyKey: key(),
    });
    s.setNow(dhakaInstant(DEMO.date, '10:00'));
    const snap = s.finalize(operator, { slotId: S.slotBananiLunch, serviceDate: DEMO.date, idempotencyKey: key() });
    expect(snap.ok && snap.value.policy).toBe('NoMeal');
  });

  it('a default-meal policy needs a default meal', () => {
    const s = server();
    expect(s.changeServiceRules(admin, {
      serviceId: S.svcBanani, effectiveFrom: '2026-12-01', operatingDays: [0, 1, 2, 3, 4], noSelectionPolicy: 'DefaultMeal',
      cutoffs: {}, reason: 'x', idempotencyKey: key(),
    })).toMatchObject({ ok: false, code: 'rules.default_meal_required' });
  });
});

describe('service activation (CMD-008)', () => {
  it('a new service cannot become active until contacts and pricing are configured', () => {
    const s = server();
    const acc = s.addAccount(admin, { name: 'Meghna Logistics Ltd', idempotencyKey: key() });
    if (!acc.ok) throw new Error(acc.message);
    const loc = s.addLocation(admin, { accountId: acc.value.id, name: 'Tongi Depot', address: 'Tongi, Gazipur', idempotencyKey: key() });
    if (!loc.ok) throw new Error(loc.message);
    const ag = s.createAgreement(admin, {
      accountId: acc.value.id, reference: 'SA-2026-021', name: 'Depot lunch', effectiveFrom: '2026-12-01',
      paymentModel: 'CompanyFunded', billingFrequency: 'Monthly', billingBasis: 'FinalizedQuantity', idempotencyKey: key(),
    });
    if (!ag.ok) throw new Error(ag.message);
    const svc = s.createService(admin, {
      agreementId: ag.value.id, name: 'Depot lunch', locationId: loc.value.id,
      periods: [{ mealPeriod: 'lunch', cutoff: { dayOffset: 0, time: '10:00' }, window: { from: '13:00', to: '14:00' } }],
      operatingDays: [6, 0, 1, 2, 3, 4], idempotencyKey: key(),
    });
    if (!svc.ok) throw new Error(svc.message);
    expect(svc.value.status).toBe('Draft');
    expect(svc.value.rules.noSelectionPolicy).toBe('NoMeal');

    const blocked = s.activateService(admin, { serviceId: svc.value.id, idempotencyKey: key() });
    expect(blocked).toMatchObject({ ok: false, code: 'service.not_ready' });
    if (!blocked.ok) expect(blocked.message).toMatch(/contact/i);

    s.addContact(admin, { accountId: acc.value.id, name: 'Rezaul Karim', phone: '01711002233', role: 'Admin manager', idempotencyKey: key() });
    const slot = s.state.slots.find((x) => x.serviceId === svc.value.id);
    if (!slot) throw new Error('slot');
    s.publishMenu(operator, { slotId: slot.id, dates: ['2026-12-01'], items: [{ itemId: S.itemDal, price: 120_00, capacity: null }], idempotencyKey: key() });
    const ok = s.activateService(admin, { serviceId: svc.value.id, idempotencyKey: key() });
    expect(ok.ok).toBe(true);
  });
});

describe('closed dates and suspensions (CMD-051 … CMD-053, CMD-056)', () => {
  it('a suspension needs a reason', () => {
    const s = server();
    expect(s.suspendService(admin, { serviceId: S.svcBanani, from: '2026-11-30', to: '2026-12-01', reason: '', idempotencyKey: key() }))
      .toMatchObject({ ok: false, code: 'suspension.reason_required' });
  });

  it('suspended dates have no service, and existing selections are cancelled with a notice', () => {
    const s = server();
    const r = s.suspendService(admin, { serviceId: S.svcBanani, from: '2026-11-30', to: '2026-12-01', reason: 'Office renovation', idempotencyKey: key() });
    expect(r.ok && r.value.cancelled).toBeGreaterThan(0);
    const slot = s.state.slots.find((x) => x.id === S.slotBananiLunch);
    if (!slot) throw new Error('slot');
    expect(s.periodState(slot, '2026-11-30')).toEqual({ state: 'NoService', closedReason: 'Suspended: Office renovation' });
    expect(s.state.selections.some((x) => x.employeeId === S.empFarhana && x.serviceDate === '2026-11-30' && !x.cancelledAt)).toBe(false);
    expect(s.state.notices.some((x) => x.employeeId === S.empFarhana && x.message.includes('Office renovation'))).toBe(true);
  });

  it('a finalized date cannot be suspended or closed', () => {
    const s = server();
    expect(s.suspendService(admin, { serviceId: S.svcBanani, from: '2026-11-26', to: '2026-11-26', reason: 'x', idempotencyKey: key() }))
      .toMatchObject({ ok: false, code: 'suspension.finalized' });
    expect(s.addClosedDate(admin, { serviceId: S.svcBanani, date: '2026-11-26', reason: 'x', idempotencyKey: key() }))
      .toMatchObject({ ok: false, code: 'closed_date.finalized' });
  });

  it('a closed date stops selection for that date (CMD-052)', () => {
    const s = server();
    s.addClosedDate(admin, { serviceId: S.svcBanani, date: '2026-12-02', reason: 'Company retreat', idempotencyKey: key() });
    const r = s.selectMeal(PERSONAS.employee, {
      employeeId: S.empFarhana, slotId: S.slotBananiLunch, serviceDate: '2026-12-02', itemId: S.itemFish, idempotencyKey: key(),
    });
    expect(r).toMatchObject({ ok: false, code: 'selection.service_closed' });
  });
});

describe('users and roles (CMD-012, CMD-014, CMD-020)', () => {
  it('a corporate admin user must be scoped to locations of their own account', () => {
    const s = server();
    expect(s.inviteUser(admin, {
      name: 'Sabina Yasmin', phone: '01811223344', role: 'corporateAdmin', accountId: S.nodi, locationIds: [S.tejgaon], idempotencyKey: key(),
    })).toMatchObject({ ok: false, code: 'user.location_not_in_account' });
  });

  it('each user has their own login: a phone number cannot be reused (CMD-020)', () => {
    const s = server();
    const taken = s.state.users[0]?.phone ?? '';
    expect(s.inviteUser(admin, { name: 'Copy', phone: taken, role: 'kitchen', idempotencyKey: key() }))
      .toMatchObject({ ok: false, code: 'user.phone_taken' });
  });

  it('a role change is audited with the old and new role', () => {
    const s = server();
    const u = s.state.users.find((x) => x.role === 'kitchen');
    if (!u) throw new Error('user');
    const r = s.updateUser(admin, { userId: u.id, role: 'operator', idempotencyKey: key() });
    expect(r.ok).toBe(true);
    expect(s.state.audit.at(-1)).toMatchObject({ action: 'user.role_changed', oldValue: 'Kitchen and dispatch', newValue: 'Catering operator' });
  });

  it('a catering admin cannot deactivate their own account', () => {
    const s = server();
    expect(s.setUserStatus(admin, { userId: admin.userId, status: 'Deactivated', idempotencyKey: key() }))
      .toMatchObject({ ok: false, code: 'user.self' });
  });
});
