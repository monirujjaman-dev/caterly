import type {
  Actor, Adjustment, AuditEntry, CommandResult, CorporateAccount, CorporateService, DbState, Eligibility, Employee,
  EmploymentStatus, FinalizedSnapshot, FulfilmentRecord, FulfilmentStage, Id, Instant, Invoice, InvoiceDispute,
  InvoiceLine, InvoicePaymentStatus, Location, MealSelection, MenuItem, Minor, PeriodState, PeriodSummary,
  PublishedItem, Role, ServiceAgreement, ServiceDate, ServiceSlot, Share, SnapshotLine,
  Allowance, NoSelectionPolicy, PaymentModel, ServiceRules, Terms, User, UserStatus,
} from '../api/types';
import { addDays, datesBetween, dayOfWeek, dhakaDate, dhakaInstant } from '../lib/time';
import { must } from '../lib/util';

/*
 * In-browser stand-in for the Caterly API. It is the authority the UI renders: every rule the
 * real backend must enforce (CMD-xxx) is enforced here, server-side from the UI's point of view.
 * It is deliberately framework-free and synchronous; src/api/client.ts adds latency,
 * persistence and change notifications.
 */

type Ok<T> = { ok: true; value: T };
const ok = <T>(value: T): Ok<T> => ({ ok: true, value });
const fail = (code: string, message: string, field?: string) => ({ ok: false as const, code, message, field });

const STAGES: FulfilmentStage[] = ['planned', 'prepared', 'dispatched', 'delivered'];
const MEAL_LABEL: Record<ServiceSlot['mealPeriod'], string> = { breakfast: 'Breakfast', lunch: 'Lunch', snacks: 'Snacks', dinner: 'Dinner' };
const DAY_TEXT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const POLICY_TEXT: Record<NoSelectionPolicy, string> = { NoMeal: 'No meal', DefaultMeal: 'Default meal', AdministratorAssignment: 'Admin assigns' };
const PAYMENT_MODEL_TEXT: Record<PaymentModel, string> = { CompanyFunded: 'Company-funded', EmployeeFunded: 'Employee-funded', SharedAllowance: 'Shared allowance' };
const ROLE_TEXT: Record<User['role'], string> = {
  cateringAdmin: 'Catering admin', operator: 'Catering operator', kitchen: 'Kitchen and dispatch', finance: 'Finance', corporateAdmin: 'Corporate admin',
};
const ROLE_ORDER: User['role'][] = ['cateringAdmin', 'operator', 'kitchen', 'finance', 'corporateAdmin'];
/** Plain BDT text for audit values (audit stores text, not formatted UI). */
const formatPlainMoney = (minor: Minor) => `BDT ${(minor / 100).toFixed(2)}`;

export interface SlotContext {
  slot: ServiceSlot;
  service: CorporateService;
  agreement: ServiceAgreement;
  account: CorporateAccount;
  location: Location;
}

export interface CalendarOption {
  item: MenuItem;
  share: Share;
  remaining: number | null;
  soldOut: boolean;
  unavailable: boolean;
}

export interface CalendarPeriod {
  slotId: Id;
  mealPeriod: ServiceSlot['mealPeriod'];
  window: ServiceSlot['window'];
  state: PeriodState;
  closedReason?: string | undefined;
  cutoffAt: Instant;
  eligible: boolean;
  selection?: { itemId: Id; itemName: string; origin: MealSelection['origin']; actorName: string; at: Instant; share: Share } | undefined;
  finalizedLine?: { itemName: string; origin: MealSelection['origin']; share: Share } | undefined;
  options: CalendarOption[];
}

export interface CalendarDay {
  date: ServiceDate;
  periods: CalendarPeriod[];
}

export interface EmployeeRow extends Employee {
  locationName: string;
  departmentName?: string | undefined;
}

export interface ContributionRow {
  employeeId: Id;
  code: string;
  name: string;
  locationName: string;
  meals: number;
  amount: Minor;
  settled: Minor;
  outstanding: Minor;
}

export class MockServer {
  state: DbState;

  constructor(state: DbState) {
    this.state = state;
  }

  /* ---------------- infrastructure ---------------- */

  setNow(at: Instant) {
    this.state.now = at;
  }

  get now() {
    return this.state.now;
  }

  get today(): ServiceDate {
    return dhakaDate(this.state.now);
  }

  private id(prefix: string) {
    this.state.seq += 1;
    return `${prefix}-${String(this.state.seq)}`;
  }

  private audit(actor: Actor | 'system', e: Omit<AuditEntry, 'id' | 'at' | 'actorName' | 'actorRole'>) {
    this.state.audit.push({
      id: this.id('aud'),
      at: this.now,
      actorName: actor === 'system' ? 'System' : actor.name,
      actorRole: actor === 'system' ? 'system' : actor.role,
      ...e,
    });
  }

  private notify(employeeId: Id, message: string) {
    this.state.notices.push({ id: this.id('ntc'), employeeId, at: this.now, message, read: false });
  }

  /** Runs a command once per actor + idempotency key; a successful result is replayed for repeats. */
  private once<T>(actor: Actor, key: string | undefined, run: () => CommandResult<T>): CommandResult<T> {
    if (!key) return run();
    const k = `${actor.userId}:${key}`;
    const prior = this.state.processedKeys[k];
    if (prior) return JSON.parse(prior) as CommandResult<T>;
    const result = run();
    // Only a command that took effect is remembered. A rejected one changed nothing, so the same
    // key may be retried once the input is fixed.
    if (result.ok) this.state.processedKeys[k] = JSON.stringify(result);
    return result;
  }

  private requireRole(actor: Actor, roles: Role[]) {
    return roles.includes(actor.role);
  }

  /* ---------------- lookups ---------------- */

  ctx(slotId: Id): SlotContext {
    const slot = this.state.slots.find((s) => s.id === slotId);
    if (!slot) throw new Error(`Unknown slot ${slotId}`);
    const service = must(this.state.services.find((s) => s.id === slot.serviceId));
    const agreement = must(this.state.agreements.find((a) => a.id === service.agreementId));
    const account = must(this.state.accounts.find((a) => a.id === agreement.accountId));
    const location = must(account.locations.find((l) => l.id === slot.locationId));
    return { slot, service, agreement, account, location };
  }

  private item(itemId: Id) {
    return must(this.state.items.find((i) => i.id === itemId));
  }

  private publication(slotId: Id, date: ServiceDate) {
    return this.state.publications.find((p) => p.slotId === slotId && p.serviceDate === date);
  }

  private snapshot(slotId: Id, date: ServiceDate) {
    return this.state.snapshots.find((s) => s.slotId === slotId && s.serviceDate === date);
  }

  private activeSelection(employeeId: Id, slotId: Id, date: ServiceDate) {
    return this.state.selections.find(
      (s) => s.employeeId === employeeId && s.slotId === slotId && s.serviceDate === date && !s.cancelledAt,
    );
  }

  private activeSelections(slotId: Id, date: ServiceDate) {
    return this.state.selections.filter((s) => s.slotId === slotId && s.serviceDate === date && !s.cancelledAt);
  }

  /** Service rules in force on a date: version 1 is the service's own fields, later versions override (CMD-009). */
  rulesOn(service: CorporateService, date: ServiceDate): ServiceRules {
    const versions = [...service.ruleVersions].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
    const base: ServiceRules = {
      version: 1, effectiveFrom: this.agreementOf(service).effectiveFrom, operatingDays: service.operatingDays,
      noSelectionPolicy: service.noSelectionPolicy, defaultItemId: service.defaultItemId, cutoffs: {},
    };
    let current = base;
    versions.forEach((v, i) => {
      if (v.effectiveFrom <= date) current = { ...v, version: i + 2 };
    });
    return current;
  }

  ruleHistory(service: CorporateService): ServiceRules[] {
    const base = this.rulesOn(service, '0000-01-01');
    const sorted = [...service.ruleVersions].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
    return [base, ...sorted.map((v, i) => ({ ...v, version: i + 2 }))];
  }

  /** Commercial terms in force on a date (CMD-009, §3.8 rule 5). */
  termsOn(agreement: ServiceAgreement, date: ServiceDate): Terms {
    const base: Terms = {
      version: 1, effectiveFrom: agreement.effectiveFrom, paymentModel: agreement.paymentModel, allowance: agreement.allowance,
      billingFrequency: agreement.billingFrequency, billingBasis: agreement.billingBasis,
    };
    const versions = [...agreement.termVersions].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
    let current = base;
    versions.forEach((v, i) => {
      if (v.effectiveFrom <= date) current = { ...v, version: i + 2 };
    });
    return current;
  }

  termHistory(agreement: ServiceAgreement): Terms[] {
    const sorted = [...agreement.termVersions].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
    return [this.termsOn(agreement, '0000-01-01'), ...sorted.map((v, i) => ({ ...v, version: i + 2 }))];
  }

  private agreementOf(service: CorporateService) {
    return must(this.state.agreements.find((a) => a.id === service.agreementId), 'agreement');
  }

  isServiceDay(service: CorporateService, date: ServiceDate) {
    return (
      service.status === 'Active' &&
      this.rulesOn(service, date).operatingDays.includes(dayOfWeek(date)) &&
      !service.closedDates.some((c) => c.date === date) &&
      !this.suspensionOn(service, date)
    );
  }

  private suspensionOn(service: CorporateService, date: ServiceDate) {
    return service.suspensions.find((x) => x.from <= date && date <= x.to);
  }

  cutoffAt(slot: ServiceSlot, date: ServiceDate): Instant {
    const { service } = this.ctx(slot.id);
    const c = this.rulesOn(service, date).cutoffs[slot.id] ?? slot.cutoff;
    return dhakaInstant(addDays(date, c.dayOffset), c.time);
  }

  periodState(slot: ServiceSlot, date: ServiceDate): { state: PeriodState; closedReason?: string | undefined } {
    const { service } = this.ctx(slot.id);
    if (service.status !== 'Active') return { state: 'NoService', closedReason: 'Service not active yet' };
    const closed = service.closedDates.find((c) => c.date === date);
    if (closed) return { state: 'NoService', closedReason: closed.reason };
    const suspension = this.suspensionOn(service, date);
    if (suspension) return { state: 'NoService', closedReason: `Suspended: ${suspension.reason}` };
    if (!this.rulesOn(service, date).operatingDays.includes(dayOfWeek(date))) return { state: 'NoService', closedReason: 'Not a service day' };
    if (!this.publication(slot.id, date)) return { state: 'NotPublished' };
    if (this.snapshot(slot.id, date)) return { state: 'Finalized' };
    if (this.now >= this.cutoffAt(slot, date)) return { state: 'Locked' };
    return { state: 'Open' };
  }

  private isActiveOn(e: Employee, date: ServiceDate) {
    return e.status === 'Active' || e.statusEffectiveFrom > date;
  }

  private isEligible(e: Employee, slot: ServiceSlot, date: ServiceDate) {
    return (
      e.locationId === slot.locationId &&
      e.eligibility.some(
        (x) => x.serviceId === slot.serviceId && x.mealPeriods.includes(slot.mealPeriod) && x.from <= date && (!x.to || date <= x.to),
      )
    );
  }

  /* ---------------- scope (tenancy and CMD-014) ---------------- */

  private canSeeSlot(actor: Actor, slot: ServiceSlot) {
    if (actor.role === 'operator' || actor.role === 'kitchen' || actor.role === 'finance') return true;
    const { account } = this.ctx(slot.id);
    if (actor.accountId !== account.id) return false;
    if (actor.role === 'corporateAdmin') return !!actor.locationIds?.includes(slot.locationId);
    const e = this.state.employees.find((x) => x.id === actor.employeeId);
    return e?.locationId === slot.locationId;
  }

  private canSeeEmployee(actor: Actor, e: Employee) {
    if (actor.role === 'operator' || actor.role === 'finance') return true;
    if (actor.role === 'employee') return actor.employeeId === e.id;
    if (actor.role === 'corporateAdmin') return actor.accountId === e.accountId && !!actor.locationIds?.includes(e.locationId);
    return false;
  }

  private scopedEmployee(actor: Actor, employeeId: Id): Employee | undefined {
    const e = this.state.employees.find((x) => x.id === employeeId);
    return e && this.canSeeEmployee(actor, e) ? e : undefined;
  }

  /* ---------------- money (§3.8) ---------------- */

  /** Company and employee shares of one meal under the terms in force on the service date (§3.8). */
  shareFor(agreementId: Id, gross: Minor, date: ServiceDate = this.today): Share {
    const t = this.termsOn(must(this.state.agreements.find((x) => x.id === agreementId)), date);
    if (t.paymentModel === 'CompanyFunded') return { gross, company: gross, employee: 0 };
    if (t.paymentModel === 'EmployeeFunded') return { gross, company: 0, employee: gross };
    const allowance = t.allowance;
    let company = 0;
    if (allowance?.kind === 'fixed') company = Math.min(gross, allowance.amount);
    // Percent allowance: half-up rounding to the poisha.
    if (allowance?.kind === 'percent') company = Math.min(gross, Math.floor((gross * allowance.percent) / 100 + 0.5));
    return { gross, company, employee: gross - company };
  }

  /* ---------------- period queries ---------------- */

  private summarize(slot: ServiceSlot, date: ServiceDate): PeriodSummary {
    const c = this.ctx(slot.id);
    const { state, closedReason } = this.periodState(slot, date);
    const pub = this.publication(slot.id, date);
    const snap = this.snapshot(slot.id, date);
    const selections = this.activeSelections(slot.id, date);
    const employees = this.state.employees.filter((e) => this.isEligible(e, slot, date) && this.isActiveOn(e, date));
    const selectedIds = new Set(selections.map((s) => s.employeeId));
    const adjustments = this.state.adjustments.filter((a) => a.slotId === slot.id && a.serviceDate === date);
    const ful = this.state.fulfilment.find((f) => f.slotId === slot.id && f.serviceDate === date);

    const items = (pub?.items ?? []).map((p) => {
      const selected = selections.filter((s) => s.itemId === p.itemId).length;
      const adjustment = adjustments.filter((a) => a.itemId === p.itemId).reduce((a, x) => a + x.delta, 0);
      const finalized = snap ? snap.lines.filter((l) => l.itemId === p.itemId).length + adjustment : null;
      return {
        item: this.item(p.itemId), published: p, selected, finalized, adjustment,
        remaining: p.capacity === null ? null : Math.max(0, p.capacity - selected),
      };
    });

    const stageTotal = (stage: FulfilmentStage) => {
      if (!ful || ful.recordedAt[stage] === undefined) return null;
      return Object.values(ful.quantities).reduce((a, q) => a + (q[stage] ?? 0), 0);
    };
    const billedLine = this.billedQuantity(c, date);

    return {
      ...c,
      serviceDate: date,
      rules: this.rulesOn(c.service, date),
      terms: this.termsOn(c.agreement, date),
      state,
      closedReason,
      cutoffAt: this.cutoffAt(slot, date),
      eligibleCount: employees.length,
      selectedCount: selections.length,
      notSelectedCount: employees.filter((e) => !selectedIds.has(e.id)).length,
      capacityTotal: pub && pub.items.every((i) => i.capacity !== null) ? pub.items.reduce((a, i) => a + (i.capacity ?? 0), 0) : null,
      items,
      snapshot: snap,
      ladder: {
        selected: pub ? selections.length : null,
        finalized: snap ? items.reduce((a, i) => a + (i.finalized ?? 0), 0) : null,
        planned: stageTotal('planned'),
        prepared: stageTotal('prepared'),
        dispatched: stageTotal('dispatched'),
        delivered: stageTotal('delivered'),
        billed: billedLine,
      },
      discrepancyCount: ful?.discrepancies.length ?? 0,
    };
  }

  private billedQuantity(c: SlotContext, date: ServiceDate): number | null {
    const inv = this.state.invoices.find(
      (i) => i.agreementId === c.agreement.id && i.status === 'Issued' && i.periodFrom <= date && date <= i.periodTo,
    );
    if (!inv) return null;
    const line = inv.lines.find((l) => l.serviceDate === date && l.locationName === c.location.name && l.mealPeriod === c.slot.mealPeriod);
    return line?.quantity ?? 0;
  }

  periodSummaries(actor: Actor, date: ServiceDate): CommandResult<PeriodSummary[]> {
    if (actor.role === 'employee') return fail('forbidden', 'This view is for the catering team and corporate admins.');
    const rows = this.state.slots
      .filter((s) => this.canSeeSlot(actor, s))
      .map((s) => this.summarize(s, date))
      .sort((a, b) => a.cutoffAt - b.cutoffAt);
    return ok(rows);
  }

  periodSummary(actor: Actor, slotId: Id, date: ServiceDate): CommandResult<PeriodSummary> {
    const slot = this.state.slots.find((s) => s.id === slotId);
    if (!slot || !this.canSeeSlot(actor, slot) || actor.role === 'employee') return fail('not_found', 'This meal period was not found.');
    return ok(this.summarize(slot, date));
  }

  unselectedEmployees(actor: Actor, slotId: Id, date: ServiceDate): CommandResult<EmployeeRow[]> {
    const slot = this.state.slots.find((s) => s.id === slotId);
    if (!slot || !this.canSeeSlot(actor, slot) || actor.role === 'employee') return fail('not_found', 'This meal period was not found.');
    const selected = new Set(this.activeSelections(slotId, date).map((s) => s.employeeId));
    const rows = this.state.employees
      .filter((e) => this.canSeeEmployee(actor, e) || actor.role === 'kitchen')
      .filter((e) => this.isEligible(e, slot, date) && this.isActiveOn(e, date) && !selected.has(e.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((e) => this.employeeRow(e));
    return ok(rows);
  }

  periodSelections(actor: Actor, slotId: Id, date: ServiceDate): CommandResult<(MealSelection & { employee: EmployeeRow; itemName: string })[]> {
    const slot = this.state.slots.find((s) => s.id === slotId);
    if (!slot || !this.canSeeSlot(actor, slot) || actor.role === 'employee') return fail('not_found', 'This meal period was not found.');
    const rows = this.activeSelections(slotId, date)
      .map((s) => ({ s, e: must(this.state.employees.find((x) => x.id === s.employeeId)) }))
      .filter(({ e }) => this.canSeeEmployee(actor, e) || actor.role === 'kitchen')
      .map(({ s, e }) => ({ ...s, employee: this.employeeRow(e), itemName: this.item(s.itemId).name }))
      .sort((a, b) => a.employee.name.localeCompare(b.employee.name));
    return ok(rows);
  }

  /* ---------------- employee calendar (CMD-013, CMD-021) ---------------- */

  employeeCalendar(actor: Actor, employeeId: Id, from: ServiceDate, to: ServiceDate): CommandResult<CalendarDay[]> {
    const e = this.scopedEmployee(actor, employeeId);
    if (!e) return fail('not_found', 'Employee not found.');
    const slots = this.state.slots.filter((s) => s.locationId === e.locationId);
    const days = datesBetween(from, to).map((date) => ({
      date,
      periods: slots.map((slot) => this.calendarPeriod(e, slot, date)),
    }));
    return ok(days);
  }

  private calendarPeriod(e: Employee, slot: ServiceSlot, date: ServiceDate): CalendarPeriod {
    const c = this.ctx(slot.id);
    const { state, closedReason } = this.periodState(slot, date);
    const pub = this.publication(slot.id, date);
    const sel = this.activeSelection(e.id, slot.id, date);
    const selections = this.activeSelections(slot.id, date);
    const options: CalendarOption[] = (pub?.items ?? []).map((p) => {
      const count = selections.filter((s) => s.itemId === p.itemId).length;
      const remaining = p.capacity === null ? null : Math.max(0, p.capacity - count);
      return {
        item: this.item(p.itemId), share: this.shareFor(c.agreement.id, p.price, date), remaining,
        soldOut: remaining === 0 && sel?.itemId !== p.itemId, unavailable: !!p.unavailable,
      };
    });
    const snap = this.snapshot(slot.id, date);
    const line = snap?.lines.find((l) => l.employeeId === e.id);
    const price = (itemId: Id) => pub?.items.find((i) => i.itemId === itemId)?.price ?? 0;
    return {
      slotId: slot.id, mealPeriod: slot.mealPeriod, window: slot.window, state, closedReason,
      cutoffAt: this.cutoffAt(slot, date),
      eligible: this.isEligible(e, slot, date) && this.isActiveOn(e, date),
      selection: sel && {
        itemId: sel.itemId, itemName: this.item(sel.itemId).name, origin: sel.origin, actorName: sel.actorName, at: sel.at,
        share: this.shareFor(c.agreement.id, price(sel.itemId), date),
      },
      finalizedLine: line && { itemName: this.item(line.itemId).name, origin: line.origin, share: { gross: line.gross, company: line.company, employee: line.employee } },
      options,
    };
  }

  employeeHistory(actor: Actor, employeeId: Id) {
    const e = this.scopedEmployee(actor, employeeId);
    if (!e) return fail('not_found', 'Employee not found.');
    const rows = this.state.selections
      .filter((s) => s.employeeId === e.id)
      .map((s) => {
        const c = this.ctx(s.slotId);
        const snap = this.snapshot(s.slotId, s.serviceDate);
        const line = snap?.lines.find((l) => l.employeeId === e.id);
        return {
          ...s, itemName: this.item(s.itemId).name, mealPeriod: c.slot.mealPeriod, locationName: c.location.name,
          finalized: !!line && line.itemId === s.itemId && !s.cancelledAt, share: line && !s.cancelledAt && line.itemId === s.itemId ? { gross: line.gross, company: line.company, employee: line.employee } : undefined,
        };
      });
    // Automatic assignments have no selection record; they come from the snapshot.
    for (const snap of this.state.snapshots) {
      const line = snap.lines.find((l) => l.employeeId === e.id && l.origin === 'Automatic');
      if (!line) continue;
      const c = this.ctx(snap.slotId);
      rows.push({
        id: `${snap.id}-${e.id}`, employeeId: e.id, slotId: snap.slotId, serviceDate: snap.serviceDate, itemId: line.itemId,
        origin: 'Automatic', actorName: 'System', at: snap.createdAt, itemName: this.item(line.itemId).name,
        mealPeriod: c.slot.mealPeriod, locationName: c.location.name, finalized: true,
        share: { gross: line.gross, company: line.company, employee: line.employee },
      });
    }
    rows.sort((a, b) => (b.serviceDate === a.serviceDate ? b.at - a.at : b.serviceDate.localeCompare(a.serviceDate)));
    return ok(rows);
  }

  notices(actor: Actor) {
    if (!actor.employeeId) return ok([]);
    return ok(this.state.notices.filter((n) => n.employeeId === actor.employeeId).sort((a, b) => b.at - a.at));
  }

  markNoticesRead(actor: Actor): CommandResult {
    for (const n of this.state.notices) if (n.employeeId === actor.employeeId) n.read = true;
    return ok(undefined);
  }

  /* ---------------- selection commands (CMD-027 … CMD-034) ---------------- */

  selectMeal(
    actor: Actor,
    cmd: { employeeId: Id; slotId: Id; serviceDate: ServiceDate; itemId: Id; reason?: string | undefined; idempotencyKey: string },
  ): CommandResult<MealSelection> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (!this.requireRole(actor, ['employee', 'corporateAdmin', 'operator'])) return fail('forbidden', 'You cannot change meal selections.');
      const e = this.scopedEmployee(actor, cmd.employeeId);
      if (!e) return fail('not_found', 'Employee not found.');
      const slot = this.state.slots.find((s) => s.id === cmd.slotId);
      if (!slot || !this.canSeeSlot(actor, slot) || this.ctx(slot.id).account.id !== e.accountId) return fail('not_found', 'This meal period was not found.');

      const { state } = this.periodState(slot, cmd.serviceDate);
      if (state === 'NoService') return fail('selection.service_closed', 'There is no service on this date.');
      if (state === 'NotPublished') return fail('selection.not_published', 'The menu for this date is not published yet.');
      if (state === 'Finalized') return fail('selection.finalized', 'This meal period is finalized. The catering team records any change as an adjustment.');
      if (!this.isActiveOn(e, cmd.serviceDate)) return fail('selection.employee_inactive', `${e.name} is ${e.status.toLowerCase()} and cannot make new selections.`);
      if (!this.isEligible(e, slot, cmd.serviceDate)) return fail('selection.not_eligible', `This meal is not included in ${actor.employeeId === e.id ? 'your' : `${e.name}'s`} plan.`);

      const afterCutoff = this.now >= this.cutoffAt(slot, cmd.serviceDate);
      const reason = cmd.reason?.trim();
      const existing = this.activeSelection(e.id, slot.id, cmd.serviceDate);
      // §3.7 Administrator assignment: between cutoff and finalization the admin assigns meals to
      // employees with no selection. That is the policy at work, not an override.
      const policyAssignment = afterCutoff && !existing && actor.role === 'corporateAdmin' && this.rulesOn(this.ctx(slot.id).service, cmd.serviceDate).noSelectionPolicy === 'AdministratorAssignment';
      if (afterCutoff && actor.role === 'employee') return fail('selection.cutoff_passed', 'Cutoff has passed. Changes are locked for this meal.');
      if (afterCutoff && !reason && !policyAssignment) return fail('selection.override_reason_required', 'A reason is required to change a selection after cutoff.', 'reason');

      const pub = must(this.publication(slot.id, cmd.serviceDate));
      const pi = pub.items.find((i) => i.itemId === cmd.itemId);
      if (!pi || pi.unavailable) return fail('selection.item_unavailable', 'This item is not available for this meal.');

      const current = this.activeSelection(e.id, slot.id, cmd.serviceDate);
      if (current?.itemId === cmd.itemId) return ok(current);
      if (pi.capacity !== null) {
        const taken = this.activeSelections(slot.id, cmd.serviceDate).filter((s) => s.itemId === cmd.itemId).length;
        if (taken >= pi.capacity) return fail('selection.capacity_reached', `${this.item(cmd.itemId).name} is sold out for this meal.`);
      }

      if (current) {
        current.cancelledAt = this.now;
        current.cancelReason = 'Changed';
      }
      const selection: MealSelection = {
        id: this.id('sel'), employeeId: e.id, slotId: slot.id, serviceDate: cmd.serviceDate, itemId: cmd.itemId,
        origin: actor.role === 'employee' ? 'Employee' : 'Administrator', actorName: actor.name, at: this.now,
      };
      this.state.selections.push(selection);
      const label = `${MEAL_LABEL[slot.mealPeriod]} ${cmd.serviceDate}`;
      this.audit(actor, {
        action: policyAssignment ? 'selection.policy_assigned' : afterCutoff ? 'selection.overridden' : current ? 'selection.changed' : 'selection.created',
        entity: `Meal selection · ${e.code} · ${label}`, entityId: selection.id, accountId: e.accountId,
        oldValue: current ? this.item(current.itemId).name : undefined, newValue: this.item(cmd.itemId).name, reason,
      });
      if (actor.role !== 'employee') {
        this.notify(e.id, `${actor.name} selected ${this.item(cmd.itemId).name} for your ${MEAL_LABEL[slot.mealPeriod].toLowerCase()} on ${cmd.serviceDate}.`);
      }
      return ok(selection);
    });
  }

  cancelSelection(
    actor: Actor,
    cmd: { employeeId: Id; slotId: Id; serviceDate: ServiceDate; reason?: string | undefined; idempotencyKey: string },
  ): CommandResult {
    return this.once(actor, cmd.idempotencyKey, () => {
      const e = this.scopedEmployee(actor, cmd.employeeId);
      if (!e) return fail('not_found', 'Employee not found.');
      const slot = this.state.slots.find((s) => s.id === cmd.slotId);
      if (!slot || !this.canSeeSlot(actor, slot)) return fail('not_found', 'This meal period was not found.');
      const { state } = this.periodState(slot, cmd.serviceDate);
      if (state === 'Finalized') return fail('selection.finalized', 'This meal period is finalized.');
      const current = this.activeSelection(e.id, slot.id, cmd.serviceDate);
      if (!current) return fail('selection.not_found', 'There is no selection to cancel.');
      const afterCutoff = this.now >= this.cutoffAt(slot, cmd.serviceDate);
      const reason = cmd.reason?.trim();
      if (afterCutoff && actor.role === 'employee') return fail('selection.cutoff_passed', 'Cutoff has passed. Changes are locked for this meal.');
      if (afterCutoff && !reason) return fail('selection.override_reason_required', 'A reason is required to cancel after cutoff.', 'reason');
      current.cancelledAt = this.now;
      current.cancelReason = reason ?? 'Cancelled';
      this.audit(actor, {
        action: afterCutoff ? 'selection.overridden' : 'selection.cancelled',
        entity: `Meal selection · ${e.code} · ${MEAL_LABEL[slot.mealPeriod]} ${cmd.serviceDate}`, entityId: current.id, accountId: e.accountId,
        oldValue: this.item(current.itemId).name, newValue: 'No meal', reason,
      });
      return ok(undefined);
    });
  }

  /* ---------------- finalization (CMD-038 … CMD-042) ---------------- */

  finalize(actor: Actor, cmd: { slotId: Id; serviceDate: ServiceDate; idempotencyKey: string }): CommandResult<FinalizedSnapshot> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (actor.role !== 'operator') return fail('forbidden', 'Only the catering team can finalize.');
      const slot = this.state.slots.find((s) => s.id === cmd.slotId);
      if (!slot) return fail('not_found', 'This meal period was not found.');
      const c = this.ctx(slot.id);
      const { state } = this.periodState(slot, cmd.serviceDate);
      if (state === 'Finalized') return fail('finalization.already_finalized', 'This meal period is already finalized.');
      if (state === 'Open') return fail('finalization.before_cutoff', 'Finalization opens at cutoff.');
      if (state !== 'Locked') return fail('finalization.not_available', 'There is nothing to finalize for this date.');

      const pub = must(this.publication(slot.id, cmd.serviceDate));
      const price = (itemId: Id) => must(pub.items.find((i) => i.itemId === itemId)).price;
      const line = (employeeId: Id, itemId: Id, origin: SnapshotLine['origin']): SnapshotLine => {
        const s = this.shareFor(c.agreement.id, price(itemId), cmd.serviceDate);
        return { employeeId, itemId, origin, gross: s.gross, company: s.company, employee: s.employee };
      };
      const selections = this.activeSelections(slot.id, cmd.serviceDate);
      const lines = selections.map((s) => line(s.employeeId, s.itemId, s.origin));
      const unserved: FinalizedSnapshot['unserved'] = [];
      const chosen = new Set(selections.map((s) => s.employeeId));
      const unselected = this.state.employees.filter(
        (e) => this.isEligible(e, slot, cmd.serviceDate) && this.isActiveOn(e, cmd.serviceDate) && !chosen.has(e.id),
      );

      const rules = this.rulesOn(c.service, cmd.serviceDate);
      if (rules.noSelectionPolicy === 'DefaultMeal' && rules.defaultItemId) {
        const defaultItemId = rules.defaultItemId;
        const def = pub.items.find((i) => i.itemId === defaultItemId && !i.unavailable);
        let used = lines.filter((l) => l.itemId === defaultItemId).length;
        for (const e of unselected) {
          if (!def || (def.capacity !== null && used >= def.capacity)) {
            unserved.push({ employeeId: e.id, reason: 'Default meal not available' });
            continue;
          }
          lines.push(line(e.id, def.itemId, 'Automatic'));
          used++;
          this.notify(e.id, `You had no selection, so ${this.item(def.itemId).name} was assigned for ${MEAL_LABEL[slot.mealPeriod].toLowerCase()} on ${cmd.serviceDate}.`);
        }
      }
      if (rules.noSelectionPolicy === 'AdministratorAssignment') {
        for (const e of unselected) unserved.push({ employeeId: e.id, reason: 'Not assigned by the corporate admin' });
      }

      const snapshot: FinalizedSnapshot = {
        id: this.id('snap'), slotId: slot.id, serviceDate: cmd.serviceDate, version: 1, createdAt: this.now,
        createdBy: actor.name, policy: rules.noSelectionPolicy, lines, unserved,
      };
      this.state.snapshots.push(snapshot);
      this.audit(actor, {
        action: 'period.finalized', entity: `${MEAL_LABEL[slot.mealPeriod]} · ${c.location.name} · ${cmd.serviceDate}`,
        entityId: snapshot.id, accountId: c.account.id, newValue: `${String(lines.length)} meals (snapshot v1)`,
      });
      return ok(snapshot);
    });
  }

  recordAdjustment(
    actor: Actor,
    cmd: { slotId: Id; serviceDate: ServiceDate; itemId: Id; delta: number; reason: string; idempotencyKey: string },
  ): CommandResult<Adjustment> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (actor.role !== 'operator') return fail('forbidden', 'Only the catering team can record adjustments.');
      const slot = this.state.slots.find((s) => s.id === cmd.slotId);
      if (!slot) return fail('not_found', 'This meal period was not found.');
      if (!this.snapshot(slot.id, cmd.serviceDate)) return fail('adjustment.not_finalized', 'Finalize the meal period before recording an adjustment.');
      if (!cmd.reason.trim()) return fail('adjustment.reason_required', 'Enter a reason for the adjustment.', 'reason');
      if (!Number.isInteger(cmd.delta) || cmd.delta === 0) return fail('adjustment.invalid_quantity', 'Enter a whole number other than zero.', 'delta');
      const sum = this.summarize(slot, cmd.serviceDate);
      const it = sum.items.find((i) => i.item.id === cmd.itemId);
      if (!it) return fail('adjustment.item_not_on_menu', 'This item is not on the menu for this meal.', 'itemId');
      if ((it.finalized ?? 0) + cmd.delta < 0) return fail('adjustment.negative_total', `The finalized quantity of ${it.item.name} cannot go below zero.`, 'delta');
      const c = this.ctx(slot.id);
      const adj: Adjustment = {
        id: this.id('adj'), slotId: slot.id, serviceDate: cmd.serviceDate, itemId: cmd.itemId, delta: cmd.delta,
        reason: cmd.reason.trim(), actorName: actor.name, at: this.now,
      };
      this.state.adjustments.push(adj);
      this.audit(actor, {
        action: 'snapshot.adjusted', entity: `${MEAL_LABEL[slot.mealPeriod]} · ${c.location.name} · ${cmd.serviceDate}`, entityId: adj.id,
        accountId: c.account.id, oldValue: `${it.item.name}: ${String(it.finalized)}`, newValue: `${it.item.name}: ${String((it.finalized ?? 0) + cmd.delta)}`, reason: adj.reason,
      });
      return ok(adj);
    });
  }

  /* ---------------- kitchen and delivery (CMD-046, CMD-047) ---------------- */

  recordFulfilment(
    actor: Actor,
    cmd: { slotId: Id; serviceDate: ServiceDate; stage: FulfilmentStage; quantities: Record<Id, number>; idempotencyKey: string },
  ): CommandResult {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (!this.requireRole(actor, ['kitchen', 'operator'])) return fail('forbidden', 'Only the catering team can record quantities.');
      const slot = this.state.slots.find((s) => s.id === cmd.slotId);
      if (!slot) return fail('not_found', 'This meal period was not found.');
      if (!this.snapshot(slot.id, cmd.serviceDate)) return fail('fulfilment.not_finalized', 'Quantities can be recorded once the meal period is finalized.');
      for (const [itemId, q] of Object.entries(cmd.quantities)) {
        if (!Number.isInteger(q) || q < 0) return fail('fulfilment.invalid_quantity', 'Enter whole numbers of zero or more.', itemId);
      }
      let rec = this.state.fulfilment.find((f) => f.slotId === slot.id && f.serviceDate === cmd.serviceDate);
      const idx = STAGES.indexOf(cmd.stage);
      const prev = idx > 0 ? STAGES[idx - 1] : undefined;
      if (prev && rec?.recordedAt[prev] === undefined) {
        return fail('fulfilment.out_of_order', `Record ${prev} quantities first.`);
      }
      if (!rec) {
        rec = { slotId: slot.id, serviceDate: cmd.serviceDate, quantities: {}, discrepancies: [], recordedAt: {} };
        this.state.fulfilment.push(rec);
      }
      const old = Object.values(rec.quantities).reduce((a, q) => a + (q[cmd.stage] ?? 0), 0);
      const wasRecorded = rec.recordedAt[cmd.stage] !== undefined;
      for (const [itemId, q] of Object.entries(cmd.quantities)) {
        rec.quantities[itemId] = { ...rec.quantities[itemId], [cmd.stage]: q };
      }
      rec.recordedAt[cmd.stage] = this.now;
      const total = Object.values(rec.quantities).reduce((a, q) => a + (q[cmd.stage] ?? 0), 0);
      const c = this.ctx(slot.id);
      this.audit(actor, {
        action: `fulfilment.${cmd.stage}`, entity: `${MEAL_LABEL[slot.mealPeriod]} · ${c.location.name} · ${cmd.serviceDate}`,
        entityId: `${slot.id}:${cmd.serviceDate}`, accountId: c.account.id,
        oldValue: wasRecorded ? String(old) : undefined, newValue: String(total),
      });
      return ok(undefined);
    });
  }

  recordDiscrepancy(
    actor: Actor,
    cmd: { slotId: Id; serviceDate: ServiceDate; itemId: Id; kind: 'Shortage' | 'Rejected'; quantity: number; note: string; idempotencyKey: string },
  ): CommandResult {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (!this.requireRole(actor, ['kitchen', 'operator'])) return fail('forbidden', 'Only the catering team can record discrepancies.');
      const rec = this.state.fulfilment.find((f) => f.slotId === cmd.slotId && f.serviceDate === cmd.serviceDate);
      if (!rec || rec.recordedAt.dispatched === undefined) return fail('discrepancy.not_dispatched', 'Record dispatched quantities first.');
      if (!Number.isInteger(cmd.quantity) || cmd.quantity <= 0) return fail('discrepancy.invalid_quantity', 'Enter a quantity of 1 or more.', 'quantity');
      if (!cmd.note.trim()) return fail('discrepancy.note_required', 'Describe what happened.', 'note');
      rec.discrepancies.push({ id: this.id('dis'), itemId: cmd.itemId, kind: cmd.kind, quantity: cmd.quantity, note: cmd.note.trim(), actorName: actor.name, at: this.now });
      const c = this.ctx(cmd.slotId);
      this.audit(actor, {
        action: 'fulfilment.discrepancy', entity: `${MEAL_LABEL[c.slot.mealPeriod]} · ${c.location.name} · ${cmd.serviceDate}`, entityId: `${cmd.slotId}:${cmd.serviceDate}`,
        accountId: c.account.id, newValue: `${cmd.kind}: ${String(cmd.quantity)} × ${this.item(cmd.itemId).name}`, reason: cmd.note.trim(),
      });
      return ok(undefined);
    });
  }

  fulfilment(actor: Actor, slotId: Id, date: ServiceDate): CommandResult<FulfilmentRecord | undefined> {
    if (!this.requireRole(actor, ['kitchen', 'operator', 'finance'])) return fail('not_found', 'Not found.');
    return ok(this.state.fulfilment.find((f) => f.slotId === slotId && f.serviceDate === date));
  }

  /* ---------------- menus (CMD-022 … CMD-025, CMD-055) ---------------- */

  publishMenu(
    actor: Actor,
    cmd: { slotId: Id; dates: ServiceDate[]; items: { itemId: Id; price: Minor; capacity: number | null }[]; idempotencyKey: string; allowPast?: boolean | undefined },
  ): CommandResult<{ published: ServiceDate[]; skipped: { date: ServiceDate; reason: string }[] }> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (actor.role !== 'operator') return fail('forbidden', 'Only the catering team can publish menus.');
      const slot = this.state.slots.find((s) => s.id === cmd.slotId);
      if (!slot) return fail('not_found', 'This meal period was not found.');
      if (cmd.items.length === 0) return fail('menu.no_items', 'Add at least one item.', 'items');
      for (const i of cmd.items) {
        if (!Number.isInteger(i.price) || i.price <= 0) return fail('menu.invalid_price', 'Every item needs a price above zero.', `price-${i.itemId}`);
        if (i.capacity !== null && (!Number.isInteger(i.capacity) || i.capacity <= 0)) return fail('menu.invalid_capacity', 'Capacity must be a whole number above zero, or empty for no limit.', `capacity-${i.itemId}`);
      }
      const c = this.ctx(slot.id);
      const published: ServiceDate[] = [];
      const skipped: { date: ServiceDate; reason: string }[] = [];
      for (const date of cmd.dates) {
        const closed = c.service.closedDates.find((x) => x.date === date);
        if (closed) { skipped.push({ date, reason: closed.reason }); continue; }
        if (!this.rulesOn(c.service, date).operatingDays.includes(dayOfWeek(date))) { skipped.push({ date, reason: 'Not a service day' }); continue; }
        const suspended = this.suspensionOn(c.service, date);
        if (suspended) { skipped.push({ date, reason: `Suspended: ${suspended.reason}` }); continue; }
        if (this.publication(slot.id, date)) { skipped.push({ date, reason: 'Already published' }); continue; }
        if (!cmd.allowPast && this.now >= this.cutoffAt(slot, date)) { skipped.push({ date, reason: 'Cutoff has passed' }); continue; }
        this.state.publications.push({
          id: this.id('pub'), slotId: slot.id, serviceDate: date,
          items: cmd.items.map<PublishedItem>((i) => ({ itemId: i.itemId, price: i.price, capacity: i.capacity })),
          publishedAt: this.now, publishedBy: actor.name,
        });
        published.push(date);
      }
      if (published.length === 0) return fail('menu.nothing_published', 'No dates were published. Check the dates you chose.');
      this.audit(actor, {
        action: 'menu.published', entity: `${MEAL_LABEL[slot.mealPeriod]} · ${c.location.name}`, entityId: slot.id, accountId: c.account.id,
        newValue: `${String(cmd.items.length)} items on ${String(published.length)} dates (${String(published[0])} to ${String(published[published.length - 1])})`,
      });
      return ok({ published, skipped });
    });
  }

  markItemUnavailable(
    actor: Actor,
    cmd: { slotId: Id; serviceDate: ServiceDate; itemId: Id; reason: string; idempotencyKey: string },
  ): CommandResult<{ affected: number }> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (actor.role !== 'operator') return fail('forbidden', 'Only the catering team can change a published menu.');
      const slot = this.state.slots.find((s) => s.id === cmd.slotId);
      if (!slot) return fail('not_found', 'This meal period was not found.');
      const pub = this.publication(slot.id, cmd.serviceDate);
      const pi = pub?.items.find((i) => i.itemId === cmd.itemId);
      if (!pub || !pi) return fail('not_found', 'This item is not on the menu.');
      if (this.snapshot(slot.id, cmd.serviceDate)) return fail('menu.finalized', 'This meal period is finalized. Record an adjustment instead.');
      if (!cmd.reason.trim()) return fail('menu.reason_required', 'Enter a reason. It is shown to affected employees.', 'reason');
      if (pi.unavailable) return fail('menu.already_unavailable', 'This item is already unavailable.');
      pi.unavailable = { at: this.now, by: actor.name, reason: cmd.reason.trim() };
      const affected = this.activeSelections(slot.id, cmd.serviceDate).filter((s) => s.itemId === cmd.itemId);
      const c = this.ctx(slot.id);
      for (const s of affected) {
        s.cancelledAt = this.now;
        s.cancelReason = `Item unavailable: ${cmd.reason.trim()}`;
        this.notify(s.employeeId, `${this.item(cmd.itemId).name} is no longer available for ${MEAL_LABEL[slot.mealPeriod].toLowerCase()} on ${cmd.serviceDate} (${cmd.reason.trim()}). Your selection was cancelled. Choose another meal before cutoff.`);
      }
      this.audit(actor, {
        action: 'menu.item_unavailable', entity: `${MEAL_LABEL[slot.mealPeriod]} · ${c.location.name} · ${cmd.serviceDate}`, entityId: pub.id,
        accountId: c.account.id, oldValue: this.item(cmd.itemId).name, newValue: `Unavailable, ${String(affected.length)} selections cancelled`, reason: cmd.reason.trim(),
      });
      return ok({ affected: affected.length });
    });
  }

  menuCalendar(actor: Actor, slotId: Id, from: ServiceDate, to: ServiceDate) {
    if (!this.requireRole(actor, ['operator', 'kitchen'])) return fail('not_found', 'Not found.');
    const slot = this.state.slots.find((s) => s.id === slotId);
    if (!slot) return fail('not_found', 'Not found.');
    return ok(datesBetween(from, to).map((date) => ({
      date, ...this.periodState(slot, date), cutoffAt: this.cutoffAt(slot, date), publication: this.publication(slotId, date),
    })));
  }

  /* ---------------- employees (CMD-012, CMD-016 … CMD-019) ---------------- */

  private employeeRow(e: Employee): EmployeeRow {
    const acc = must(this.state.accounts.find((a) => a.id === e.accountId));
    return {
      ...e, locationName: acc.locations.find((l) => l.id === e.locationId)?.name ?? '',
      departmentName: acc.departments.find((d) => d.id === e.departmentId)?.name,
    };
  }

  listEmployees(
    actor: Actor,
    q: { query?: string | undefined; locationId?: Id | undefined; status?: EmploymentStatus | '' | undefined; page: number; pageSize: number },
  ): CommandResult<{ rows: EmployeeRow[]; total: number }> {
    if (!this.requireRole(actor, ['corporateAdmin', 'operator'])) return fail('forbidden', 'You cannot view employees.');
    const text = q.query?.trim().toLowerCase();
    const all = this.state.employees
      .filter((e) => this.canSeeEmployee(actor, e))
      .filter((e) => !q.locationId || e.locationId === q.locationId)
      .filter((e) => !q.status || e.status === q.status)
      .filter((e) => !text || e.name.toLowerCase().includes(text) || e.code.toLowerCase().includes(text) || e.phone.includes(text))
      .sort((a, b) => a.code.localeCompare(b.code));
    const start = (q.page - 1) * q.pageSize;
    return ok({ rows: all.slice(start, start + q.pageSize).map((e) => this.employeeRow(e)), total: all.length });
  }

  getEmployee(actor: Actor, employeeId: Id): CommandResult<EmployeeRow> {
    const e = this.scopedEmployee(actor, employeeId);
    return e ? ok(this.employeeRow(e)) : fail('not_found', 'Employee not found.');
  }

  private validateNewEmployee(actor: Actor, input: { code: string; name: string; phone: string; locationId: Id }, pending: string[] = []) {
    if (!input.code.trim()) return fail('employee.code_required', 'Enter the employee ID.', 'code');
    if (this.state.employees.some((e) => e.accountId === actor.accountId && e.code.toLowerCase() === input.code.trim().toLowerCase()) || pending.includes(input.code.trim().toLowerCase())) {
      return fail('employee.code_taken', `Employee ID ${input.code.trim()} is already in use.`, 'code');
    }
    if (!input.name.trim()) return fail('employee.name_required', 'Enter the employee name.', 'name');
    if (!/^01[3-9]\d{8}$/.test(input.phone.trim())) return fail('employee.phone_invalid', 'Enter an 11-digit mobile number that starts with 01, for example 01712345678.', 'phone');
    if (!actor.locationIds?.includes(input.locationId)) return fail('employee.location_not_permitted', 'Choose one of your locations.', 'locationId');
    return null;
  }

  addEmployee(
    actor: Actor,
    cmd: { code: string; name: string; phone: string; departmentId?: Id | undefined; locationId: Id; eligibility: Eligibility[]; idempotencyKey: string },
  ): CommandResult<EmployeeRow> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (actor.role !== 'corporateAdmin' || !actor.accountId) return fail('forbidden', 'Only corporate admins can add employees.');
      const err = this.validateNewEmployee(actor, cmd);
      if (err) return err;
      const e: Employee = {
        id: this.id('emp'), accountId: actor.accountId, code: cmd.code.trim(), name: cmd.name.trim(), phone: cmd.phone.trim(),
        departmentId: cmd.departmentId || undefined, locationId: cmd.locationId, status: 'Active', statusEffectiveFrom: this.today,
        eligibility: cmd.eligibility,
      };
      this.state.employees.push(e);
      this.audit(actor, { action: 'employee.added', entity: `Employee · ${e.code}`, entityId: e.id, accountId: e.accountId, newValue: e.name });
      return ok(this.employeeRow(e));
    });
  }

  importEmployees(
    actor: Actor,
    cmd: { rows: { code: string; name: string; phone: string; location: string; department: string }[]; idempotencyKey: string },
  ): CommandResult<{ created: number; errors: { row: number; message: string }[] }> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (actor.role !== 'corporateAdmin' || !actor.accountId) return fail('forbidden', 'Only corporate admins can import employees.');
      const acc = must(this.state.accounts.find((a) => a.id === actor.accountId));
      const errors: { row: number; message: string }[] = [];
      const prepared: Employee[] = [];
      const pending: string[] = [];
      cmd.rows.forEach((r, i) => {
        const loc = acc.locations.find((l) => l.name.toLowerCase() === r.location.trim().toLowerCase());
        if (!loc) { errors.push({ row: i + 1, message: `Unknown location "${r.location}".` }); return; }
        const err = this.validateNewEmployee(actor, { ...r, locationId: loc.id }, pending);
        if (err) { errors.push({ row: i + 1, message: err.message }); return; }
        pending.push(r.code.trim().toLowerCase());
        const dep = acc.departments.find((d) => d.name.toLowerCase() === r.department.trim().toLowerCase());
        const svc = this.state.slots.find((s) => s.locationId === loc.id);
        const periods = this.state.slots.filter((s) => s.locationId === loc.id).map((s) => s.mealPeriod);
        prepared.push({
          id: '', accountId: acc.id, code: r.code.trim(), name: r.name.trim(), phone: r.phone.trim(), departmentId: dep?.id,
          locationId: loc.id, status: 'Active', statusEffectiveFrom: this.today,
          eligibility: svc ? [{ serviceId: svc.serviceId, mealPeriods: periods, from: this.today }] : [],
        });
      });
      if (cmd.rows.length === 0) errors.push({ row: 0, message: 'The file has no employee rows.' });
      if (errors.length) return ok({ created: 0, errors });
      for (const e of prepared) {
        e.id = this.id('emp');
        this.state.employees.push(e);
      }
      this.audit(actor, { action: 'employee.imported', entity: 'Employees', entityId: acc.id, accountId: acc.id, newValue: `${String(prepared.length)} employees` });
      return ok({ created: prepared.length, errors: [] });
    });
  }

  updateEligibility(actor: Actor, cmd: { employeeId: Id; eligibility: Eligibility[]; idempotencyKey: string }): CommandResult {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (actor.role !== 'corporateAdmin') return fail('forbidden', 'Only corporate admins can change eligibility.');
      const e = this.scopedEmployee(actor, cmd.employeeId);
      if (!e) return fail('not_found', 'Employee not found.');
      const describe = (el: Eligibility[]) => el.map((x) => `${x.mealPeriods.map((m) => MEAL_LABEL[m]).join(', ') || 'None'} from ${x.from}${x.to ? ` to ${x.to}` : ''}`).join('; ') || 'None';
      for (const x of cmd.eligibility) if (x.to && x.to < x.from) return fail('eligibility.invalid_range', 'The end date must be on or after the start date.', 'to');
      const old = describe(e.eligibility);
      e.eligibility = cmd.eligibility;
      this.audit(actor, { action: 'eligibility.changed', entity: `Employee · ${e.code}`, entityId: e.id, accountId: e.accountId, oldValue: old, newValue: describe(e.eligibility) });
      return ok(undefined);
    });
  }

  changeStatus(actor: Actor, cmd: { employeeId: Id; status: EmploymentStatus; effectiveFrom: ServiceDate; reason: string; idempotencyKey: string }): CommandResult {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (actor.role !== 'corporateAdmin') return fail('forbidden', 'Only corporate admins can change employee status.');
      const e = this.scopedEmployee(actor, cmd.employeeId);
      if (!e) return fail('not_found', 'Employee not found.');
      if (cmd.status !== 'Active' && !cmd.reason.trim()) return fail('employee.reason_required', 'Enter a reason for the status change.', 'reason');
      if (cmd.effectiveFrom < this.today) return fail('employee.effective_in_past', 'The effective date cannot be in the past.', 'effectiveFrom');
      const old = `${e.status} from ${e.statusEffectiveFrom}`;
      e.status = cmd.status;
      e.statusEffectiveFrom = cmd.effectiveFrom;
      this.audit(actor, {
        action: 'employee.status_changed', entity: `Employee · ${e.code}`, entityId: e.id, accountId: e.accountId,
        oldValue: old, newValue: `${cmd.status} from ${cmd.effectiveFrom}`, reason: cmd.reason.trim() || undefined,
      });
      return ok(undefined);
    });
  }

  /* ---------------- billing (CMD-043 … CMD-050, §3.8) ---------------- */

  agreementsView(actor: Actor) {
    const visible = this.state.agreements.filter((a) => actor.role !== 'corporateAdmin' || a.accountId === actor.accountId);
    return ok(visible.map((a) => ({
      agreement: a,
      terms: this.termsOn(a, this.today),
      account: must(this.state.accounts.find((x) => x.id === a.accountId)),
      services: this.state.services.filter((s) => s.agreementId === a.id).map((s) => this.serviceView(s)),
    })));
  }

  generateInvoice(actor: Actor, cmd: { agreementId: Id; from: ServiceDate; to: ServiceDate; idempotencyKey: string }): CommandResult<Invoice & { pendingDates: number }> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (actor.role !== 'finance') return fail('forbidden', 'Only finance can create invoices.');
      const a = this.state.agreements.find((x) => x.id === cmd.agreementId);
      if (!a) return fail('not_found', 'Agreement not found.');
      if (cmd.to < cmd.from) return fail('invoice.invalid_period', 'The period end must be on or after its start.', 'to');
      const overlapping = this.state.invoices.filter((i) => i.agreementId === a.id && i.status !== 'Void' && i.periodFrom <= cmd.to && cmd.from <= i.periodTo);
      if (overlapping.some((i) => i.status === 'Issued')) return fail('invoice.period_already_issued', 'An issued invoice already covers part of this period. Corrections need a credit or debit note.');
      const slots = this.state.slots.filter((s) => this.ctx(s.id).agreement.id === a.id);
      const lines: InvoiceLine[] = [];
      let pendingDates = 0;
      for (const date of datesBetween(cmd.from, cmd.to)) {
        for (const slot of slots) {
          const snap = this.snapshot(slot.id, date);
          if (!snap) continue;
          const pub = must(this.publication(slot.id, date));
          const sum = this.summarize(slot, date);
          const ful = this.state.fulfilment.find((f) => f.slotId === slot.id && f.serviceDate === date);
          const basis = this.termsOn(a, date).billingBasis;
          if (basis === 'DeliveredQuantity' && ful?.recordedAt.delivered === undefined) { pendingDates++; continue; }
          let quantity = 0, gross = 0, companyShare = 0, employeeShare = 0;
          for (const it of sum.items) {
            const q = basis === 'DeliveredQuantity' ? ful?.quantities[it.item.id]?.delivered ?? 0 : it.finalized ?? 0;
            if (!q) continue;
            // Each meal is priced from its snapshot line where one exists (price snapshot), else the published price.
            const snapLine = snap.lines.find((l) => l.itemId === it.item.id);
            const share = snapLine ? { gross: snapLine.gross, company: snapLine.company, employee: snapLine.employee } : this.shareFor(a.id, must(pub.items.find((p) => p.itemId === it.item.id)).price, date);
            quantity += q;
            gross += share.gross * q;
            companyShare += share.company * q;
            employeeShare += share.employee * q;
          }
          if (quantity) lines.push({ serviceDate: date, locationName: this.ctx(slot.id).location.name, mealPeriod: slot.mealPeriod, quantity, gross, companyShare, employeeShare });
        }
      }
      if (lines.length === 0) return fail('invoice.empty', 'There are no billable meals in this period yet.');
      for (const d of overlapping) d.status = 'Void';
      const month = cmd.from.slice(0, 7);
      const n = this.state.invoices.filter((i) => i.number.startsWith(`INV-${month}`)).length + 1;
      const inv: Invoice = {
        id: this.id('inv'), number: `INV-${month}-${String(n).padStart(3, '0')}${a.accountId === 'acc-padma' ? 'P' : 'N'}`,
        accountId: a.accountId, agreementId: a.id, periodFrom: cmd.from, periodTo: cmd.to, status: 'Draft', lines, adjustments: [],
        totalGross: lines.reduce((x, l) => x + l.gross, 0), totalCompany: lines.reduce((x, l) => x + l.companyShare, 0),
        totalEmployee: lines.reduce((x, l) => x + l.employeeShare, 0), createdAt: this.now,
      };
      this.state.invoices.push(inv);
      this.audit(actor, { action: 'invoice.drafted', entity: `Invoice · ${inv.number}`, entityId: inv.id, accountId: a.accountId, newValue: `${String(inv.lines.length)} lines` });
      return ok({ ...inv, pendingDates });
    });
  }

  issueInvoice(actor: Actor, cmd: { invoiceId: Id; idempotencyKey: string }): CommandResult<Invoice> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (actor.role !== 'finance') return fail('forbidden', 'Only finance can issue invoices.');
      const inv = this.state.invoices.find((i) => i.id === cmd.invoiceId);
      if (!inv) return fail('not_found', 'Invoice not found.');
      if (inv.status !== 'Draft') return fail('invoice.not_draft', 'Only a draft invoice can be issued. Issued invoices are never changed.');
      inv.status = 'Issued';
      inv.issuedAt = this.now;
      inv.issuedBy = actor.name;
      this.audit(actor, { action: 'invoice.issued', entity: `Invoice · ${inv.number}`, entityId: inv.id, accountId: inv.accountId, newValue: String(inv.totalCompany) });
      return ok(inv);
    });
  }

  invoiceBalance(invoiceId: Id): Minor {
    const inv = must(this.state.invoices.find((i) => i.id === invoiceId));
    const paid = this.state.payments.filter((p) => p.invoiceId === invoiceId).reduce((a, p) => a + p.amount, 0);
    return inv.totalCompany + inv.adjustments.reduce((a, x) => a + x.amount, 0) - paid;
  }

  invoicePaymentStatus(invoiceId: Id): InvoicePaymentStatus {
    const inv = must(this.state.invoices.find((i) => i.id === invoiceId));
    const balance = this.invoiceBalance(invoiceId);
    if (balance <= 0) return 'Paid';
    return balance < inv.totalCompany ? 'PartiallyPaid' : 'Unpaid';
  }

  listInvoices(actor: Actor) {
    if (!this.requireRole(actor, ['finance', 'corporateAdmin', 'operator'])) return fail('forbidden', 'You cannot view invoices.');
    const rows = this.state.invoices
      .filter((i) => i.status !== 'Void')
      .filter((i) => actor.role !== 'corporateAdmin' || (i.accountId === actor.accountId && i.status === 'Issued'))
      .map((i) => this.invoiceView(i))
      .sort((a, b) => b.invoice.periodFrom.localeCompare(a.invoice.periodFrom) || a.account.name.localeCompare(b.account.name));
    return ok(rows);
  }

  private invoiceView(i: Invoice) {
    return {
      invoice: i,
      account: must(this.state.accounts.find((a) => a.id === i.accountId)),
      agreement: must(this.state.agreements.find((a) => a.id === i.agreementId)),
      terms: this.termsOn(must(this.state.agreements.find((x) => x.id === i.agreementId)), i.periodFrom),
      paymentStatus: i.status === 'Issued' ? this.invoicePaymentStatus(i.id) : undefined,
      balance: this.invoiceBalance(i.id),
      payments: this.state.payments.filter((p) => p.invoiceId === i.id).sort((a, b) => a.at - b.at),
      disputes: this.state.disputes.filter((d) => d.invoiceId === i.id),
    };
  }

  getInvoice(actor: Actor, invoiceId: Id) {
    const r = this.listInvoices(actor);
    if (!r.ok) return r;
    const inv = this.state.invoices.find((i) => i.id === invoiceId);
    if (!inv || (actor.role === 'corporateAdmin' && (inv.accountId !== actor.accountId || inv.status !== 'Issued'))) return fail('not_found', 'Invoice not found.');
    return ok(this.invoiceView(inv));
  }

  recordPayment(actor: Actor, cmd: { invoiceId: Id; amount: Minor; receivedOn: ServiceDate; reference: string; idempotencyKey: string }): CommandResult {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (actor.role !== 'finance') return fail('forbidden', 'Only finance can record payments.');
      const inv = this.state.invoices.find((i) => i.id === cmd.invoiceId);
      if (!inv) return fail('not_found', 'Invoice not found.');
      if (inv.status !== 'Issued') return fail('payment.invoice_not_issued', 'Payments can be recorded only against an issued invoice.');
      if (!Number.isInteger(cmd.amount) || cmd.amount <= 0) return fail('payment.invalid_amount', 'Enter an amount above zero.', 'amount');
      if (cmd.amount > this.invoiceBalance(inv.id)) return fail('payment.exceeds_balance', 'The amount is more than the outstanding balance. Record an advance or credit instead.', 'amount');
      if (!cmd.reference.trim()) return fail('payment.reference_required', 'Enter the bank or cheque reference.', 'reference');
      if (cmd.receivedOn > this.today) return fail('payment.future_date', 'The received date cannot be in the future.', 'receivedOn');
      this.state.payments.push({ id: this.id('pay'), invoiceId: inv.id, amount: cmd.amount, receivedOn: cmd.receivedOn, reference: cmd.reference.trim(), recordedBy: actor.name, at: this.now });
      this.audit(actor, { action: 'payment.recorded', entity: `Invoice · ${inv.number}`, entityId: inv.id, accountId: inv.accountId, newValue: `${String(cmd.amount)} (${cmd.reference.trim()})` });
      return ok(undefined);
    });
  }

  openDispute(actor: Actor, cmd: { invoiceId: Id; amount: Minor; reason: string; owner: string; idempotencyKey: string }): CommandResult<InvoiceDispute> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (!this.requireRole(actor, ['finance'])) return fail('forbidden', 'Only finance can record a dispute.');
      const inv = this.state.invoices.find((i) => i.id === cmd.invoiceId);
      if (!inv || inv.status !== 'Issued') return fail('dispute.invoice_not_issued', 'Disputes are recorded against issued invoices.');
      if (!Number.isInteger(cmd.amount) || cmd.amount <= 0 || cmd.amount > inv.totalCompany) return fail('dispute.invalid_amount', 'Enter a disputed amount between zero and the invoice total.', 'amount');
      if (!cmd.reason.trim()) return fail('dispute.reason_required', 'Enter the reason the customer gave.', 'reason');
      if (!cmd.owner.trim()) return fail('dispute.owner_required', 'Name who owns the resolution.', 'owner');
      const d: InvoiceDispute = {
        id: this.id('dsp'), invoiceId: inv.id, amount: cmd.amount, reason: cmd.reason.trim(), owner: cmd.owner.trim(), status: 'Open',
        history: [{ at: this.now, actorName: actor.name, note: `Opened: ${cmd.reason.trim()}` }],
      };
      this.state.disputes.push(d);
      this.audit(actor, { action: 'dispute.opened', entity: `Invoice · ${inv.number}`, entityId: d.id, accountId: inv.accountId, newValue: String(cmd.amount), reason: d.reason });
      return ok(d);
    });
  }

  resolveDispute(actor: Actor, cmd: { disputeId: Id; note: string; idempotencyKey: string }): CommandResult {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (actor.role !== 'finance') return fail('forbidden', 'Only finance can resolve disputes.');
      const d = this.state.disputes.find((x) => x.id === cmd.disputeId);
      if (!d) return fail('not_found', 'Dispute not found.');
      if (d.status === 'Resolved') return fail('dispute.already_resolved', 'This dispute is already resolved.');
      if (!cmd.note.trim()) return fail('dispute.note_required', 'Describe how it was resolved.', 'note');
      d.status = 'Resolved';
      d.history.push({ at: this.now, actorName: actor.name, note: `Resolved: ${cmd.note.trim()}` });
      const inv = must(this.state.invoices.find((i) => i.id === d.invoiceId));
      this.audit(actor, { action: 'dispute.resolved', entity: `Invoice · ${inv.number}`, entityId: d.id, accountId: inv.accountId, reason: cmd.note.trim() });
      return ok(undefined);
    });
  }

  /** Employee contributions are recorded, with settlement status; the collection channel is open (§3.8). */
  contributions(actor: Actor, month: string): CommandResult<{ rows: ContributionRow[]; totalAmount: Minor; totalOutstanding: Minor }> {
    if (actor.role !== 'finance') return fail('forbidden', 'Only finance can view employee contributions.');
    const map = new Map<Id, ContributionRow>();
    for (const snap of this.state.snapshots) {
      if (!snap.serviceDate.startsWith(month)) continue;
      for (const l of snap.lines) {
        if (l.employee <= 0) continue;
        const e = must(this.state.employees.find((x) => x.id === l.employeeId));
        const row = map.get(e.id) ?? { employeeId: e.id, code: e.code, name: e.name, locationName: this.employeeRow(e).locationName, meals: 0, amount: 0, settled: 0, outstanding: 0 };
        row.meals += 1;
        row.amount += l.employee;
        map.set(e.id, row);
      }
    }
    for (const s of this.state.settlements) {
      const row = map.get(s.employeeId);
      if (row && s.month === month) row.settled += s.amount;
    }
    const rows = [...map.values()].map((r) => ({ ...r, outstanding: r.amount - r.settled })).sort((a, b) => a.code.localeCompare(b.code));
    return ok({
      rows,
      totalAmount: rows.reduce((a, r) => a + r.amount, 0),
      totalOutstanding: rows.reduce((a, r) => a + r.outstanding, 0),
    });
  }

  recordSettlement(actor: Actor, cmd: { employeeId: Id; month: string; amount: Minor; reference: string; idempotencyKey: string }): CommandResult {
    return this.once(actor, cmd.idempotencyKey, () => {
      const rows = this.contributions(actor, cmd.month);
      if (!rows.ok) return rows;
      const row = rows.value.rows.find((r) => r.employeeId === cmd.employeeId);
      if (!row) return fail('not_found', 'No contribution recorded for this employee in this month.');
      if (!Number.isInteger(cmd.amount) || cmd.amount <= 0) return fail('settlement.invalid_amount', 'Enter an amount above zero.', 'amount');
      if (cmd.amount > row.outstanding) return fail('settlement.exceeds_outstanding', 'The amount is more than the outstanding contribution.', 'amount');
      if (!cmd.reference.trim()) return fail('settlement.reference_required', 'Enter a reference for the settlement.', 'reference');
      this.state.settlements.push({ id: this.id('stl'), employeeId: cmd.employeeId, month: cmd.month, amount: cmd.amount, reference: cmd.reference.trim(), recordedBy: actor.name, at: this.now });
      this.audit(actor, { action: 'contribution.settled', entity: `Employee contribution · ${row.code} · ${cmd.month}`, entityId: cmd.employeeId, newValue: String(cmd.amount), reason: cmd.reference.trim() });
      return ok(undefined);
    });
  }

  /* ---------------- catering admin: accounts, agreements, services, users ---------------- */

  private requireCateringAdmin(actor: Actor) {
    return actor.role === 'cateringAdmin';
  }

  /** Effective dates for changed terms and rules must be after today: changes are prospective (CMD-009). */
  private prospective(date: ServiceDate) {
    return /^\d{4}-\d{2}-\d{2}$/.test(date) && date > this.today;
  }

  private describeTerms(t: Pick<Terms, 'paymentModel' | 'allowance' | 'billingFrequency' | 'billingBasis'>) {
    const model = PAYMENT_MODEL_TEXT[t.paymentModel];
    const allowance = t.allowance?.kind === 'fixed' ? `, allowance ${formatPlainMoney(t.allowance.amount)} per meal` : t.allowance?.kind === 'percent' ? `, allowance ${String(t.allowance.percent)}%` : '';
    return `${model}${allowance}; billed ${t.billingFrequency.toLowerCase()} on ${t.billingBasis === 'FinalizedQuantity' ? 'finalized' : 'delivered'} quantity`;
  }

  private describeRules(r: Pick<ServiceRules, 'operatingDays' | 'noSelectionPolicy' | 'cutoffs'>) {
    const days = r.operatingDays.map((d) => DAY_TEXT[d]).join(', ');
    const cutoffs = Object.entries(r.cutoffs).map(([slotId, c]) => {
      const slot = this.state.slots.find((x) => x.id === slotId);
      return `${slot ? MEAL_LABEL[slot.mealPeriod] : slotId} cutoff ${c.time}${c.dayOffset ? ' the day before' : ''}`;
    });
    return [`Days ${days}`, `policy ${POLICY_TEXT[r.noSelectionPolicy]}`, ...cutoffs].join('; ');
  }

  private validateTerms(cmd: { paymentModel: PaymentModel; allowance?: Allowance | undefined }) {
    if (cmd.paymentModel === 'SharedAllowance') {
      const a = cmd.allowance;
      if (!a) return fail('terms.allowance_required', 'Enter the company allowance for a shared allowance.', 'allowance');
      if (a.kind === 'fixed' && (!Number.isInteger(a.amount) || a.amount <= 0)) return fail('terms.invalid_allowance', 'Enter an allowance above zero.', 'allowance');
      if (a.kind === 'percent' && !(a.percent > 0 && a.percent < 100)) return fail('terms.invalid_allowance', 'Enter a percentage between 0 and 100.', 'allowance');
    }
    return null;
  }

  setupOverview(actor: Actor) {
    if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can manage setup.');
    return ok(this.state.accounts.map((acc) => {
      const agreements = this.state.agreements.filter((a) => a.accountId === acc.id);
      const services = this.state.services.filter((s) => agreements.some((a) => a.id === s.agreementId));
      return {
        account: acc,
        agreements: agreements.length,
        activeServices: services.filter((s) => s.status === 'Active').length,
        draftServices: services.filter((s) => s.status === 'Draft').length,
        employees: this.state.employees.filter((e) => e.accountId === acc.id && e.status === 'Active').length,
        admins: this.state.users.filter((u) => u.role === 'corporateAdmin' && u.accountId === acc.id && u.status !== 'Deactivated').length,
      };
    }));
  }

  accountDetail(actor: Actor, accountId: Id) {
    if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can manage setup.');
    const account = this.state.accounts.find((a) => a.id === accountId);
    if (!account) return fail('not_found', 'Corporate account not found.');
    return ok({
      account,
      agreements: this.state.agreements.filter((a) => a.accountId === accountId).map((a) => ({
        agreement: a, terms: this.termsOn(a, this.today), status: this.agreementStatus(a),
        services: this.state.services.filter((s) => s.agreementId === a.id),
      })),
      admins: this.state.users.filter((u) => u.role === 'corporateAdmin' && u.accountId === accountId),
      employeesByLocation: Object.fromEntries(account.locations.map((l) => [l.id, this.state.employees.filter((e) => e.locationId === l.id && e.status === 'Active').length])),
    });
  }

  private agreementStatus(a: ServiceAgreement): 'Draft' | 'Active' | 'Scheduled' {
    const services = this.state.services.filter((s) => s.agreementId === a.id);
    if (!services.some((s) => s.status === 'Active')) return 'Draft';
    return a.effectiveFrom > this.today ? 'Scheduled' : 'Active';
  }

  agreementDetail(actor: Actor, agreementId: Id) {
    if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can manage setup.');
    const agreement = this.state.agreements.find((a) => a.id === agreementId);
    if (!agreement) return fail('not_found', 'Service agreement not found.');
    const account = must(this.state.accounts.find((x) => x.id === agreement.accountId));
    return ok({
      agreement, account, status: this.agreementStatus(agreement),
      termsToday: this.termsOn(agreement, this.today), terms: this.termHistory(agreement),
      services: this.state.services.filter((s) => s.agreementId === agreement.id).map((s) => this.serviceView(s)),
    });
  }

  private serviceView(service: CorporateService) {
    const rulesToday = this.rulesOn(service, this.today);
    return {
      service,
      rulesToday,
      rules: this.ruleHistory(service),
      defaultItem: rulesToday.defaultItemId ? this.item(rulesToday.defaultItemId) : undefined,
      slots: this.state.slots.filter((x) => x.serviceId === service.id).map((slot) => ({
        slot, location: this.ctx(slot.id).location, cutoffToday: rulesToday.cutoffs[slot.id] ?? slot.cutoff,
      })),
      readiness: this.readiness(service),
    };
  }

  serviceDetail(actor: Actor, serviceId: Id) {
    if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can manage setup.');
    const service = this.state.services.find((s) => s.id === serviceId);
    if (!service) return fail('not_found', 'Service not found.');
    const agreement = this.agreementOf(service);
    return ok({ ...this.serviceView(service), agreement, account: must(this.state.accounts.find((a) => a.id === agreement.accountId)), items: this.state.items });
  }

  /** CMD-008: what must be configured before a service can become active. */
  readiness(service: CorporateService): { key: string; label: string; ok: boolean; detail: string }[] {
    const agreement = this.agreementOf(service);
    const account = must(this.state.accounts.find((a) => a.id === agreement.accountId));
    const slots = this.state.slots.filter((s) => s.serviceId === service.id);
    const rules = this.rulesOn(service, this.today);
    const terms = this.termsOn(agreement, this.today);
    const priced = this.state.publications.some((p) => slots.some((s) => s.id === p.slotId) && p.serviceDate >= this.today);
    return [
      { key: 'locations', label: 'Location and meal periods', ok: slots.length > 0, detail: slots.length ? `${String(slots.length)} meal period${slots.length === 1 ? '' : 's'} at ${[...new Set(slots.map((s) => this.ctx(s.id).location.name))].join(', ')}` : 'Add at least one meal period at a location.' },
      { key: 'contacts', label: 'Contacts', ok: account.contacts.length > 0, detail: account.contacts.length ? account.contacts.map((c) => c.name).join(', ') : `Add a contact person for ${account.name}.` },
      { key: 'schedule', label: 'Schedule and cutoff', ok: rules.operatingDays.length > 0 && slots.length > 0, detail: rules.operatingDays.length ? rules.operatingDays.map((d) => DAY_TEXT[d]).join(', ') : 'Choose the service days.' },
      { key: 'payment', label: 'Payment model', ok: !this.validateTerms(terms), detail: this.describeTerms(terms) },
      { key: 'policy', label: 'Meal policy', ok: rules.noSelectionPolicy !== 'DefaultMeal' || !!rules.defaultItemId, detail: `No-selection policy: ${POLICY_TEXT[rules.noSelectionPolicy]}` },
      { key: 'pricing', label: 'Pricing', ok: priced, detail: priced ? 'A priced menu is published for an upcoming date.' : 'Ask the catering team to publish a priced menu for an upcoming date.' },
    ];
  }

  addAccount(actor: Actor, cmd: { name: string; idempotencyKey: string }): CommandResult<CorporateAccount> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can add corporate accounts.');
      const name = cmd.name.trim();
      if (!name) return fail('account.name_required', 'Enter the company name.', 'name');
      if (this.state.accounts.some((a) => a.name.toLowerCase() === name.toLowerCase())) return fail('account.name_taken', `${name} is already a corporate account.`, 'name');
      const account: CorporateAccount = { id: this.id('acc'), tenantId: this.state.tenant.id, name, locations: [], departments: [], contacts: [] };
      this.state.accounts.push(account);
      this.audit(actor, { action: 'account.created', entity: `Corporate account · ${name}`, entityId: account.id, accountId: account.id, newValue: name });
      return ok(account);
    });
  }

  addLocation(actor: Actor, cmd: { accountId: Id; name: string; address: string; idempotencyKey: string }): CommandResult<Location> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can add locations.');
      const account = this.state.accounts.find((a) => a.id === cmd.accountId);
      if (!account) return fail('not_found', 'Corporate account not found.');
      if (!cmd.name.trim()) return fail('location.name_required', 'Enter the location name.', 'name');
      if (!cmd.address.trim()) return fail('location.address_required', 'Enter the delivery address.', 'address');
      if (account.locations.some((l) => l.name.toLowerCase() === cmd.name.trim().toLowerCase())) return fail('location.name_taken', 'This account already has a location with that name.', 'name');
      const loc: Location = { id: this.id('loc'), accountId: account.id, name: cmd.name.trim(), address: cmd.address.trim() };
      account.locations.push(loc);
      this.audit(actor, { action: 'account.location_added', entity: `Corporate account · ${account.name}`, entityId: loc.id, accountId: account.id, newValue: `${loc.name}, ${loc.address}` });
      return ok(loc);
    });
  }

  addDepartment(actor: Actor, cmd: { accountId: Id; name: string; idempotencyKey: string }): CommandResult {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can add departments.');
      const account = this.state.accounts.find((a) => a.id === cmd.accountId);
      if (!account) return fail('not_found', 'Corporate account not found.');
      const name = cmd.name.trim();
      if (!name) return fail('department.name_required', 'Enter the department name.', 'name');
      if (account.departments.some((d) => d.name.toLowerCase() === name.toLowerCase())) return fail('department.name_taken', 'This department already exists.', 'name');
      account.departments.push({ id: this.id('dep'), name });
      this.audit(actor, { action: 'account.department_added', entity: `Corporate account · ${account.name}`, entityId: account.id, accountId: account.id, newValue: name });
      return ok(undefined);
    });
  }

  addContact(actor: Actor, cmd: { accountId: Id; name: string; phone: string; role: string; idempotencyKey: string }): CommandResult {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can add contacts.');
      const account = this.state.accounts.find((a) => a.id === cmd.accountId);
      if (!account) return fail('not_found', 'Corporate account not found.');
      if (!cmd.name.trim()) return fail('contact.name_required', 'Enter the contact name.', 'name');
      if (!/^01[3-9]\d{8}$/.test(cmd.phone.trim())) return fail('contact.phone_invalid', 'Enter an 11-digit mobile number that starts with 01.', 'phone');
      account.contacts.push({ id: this.id('con'), name: cmd.name.trim(), phone: cmd.phone.trim(), role: cmd.role.trim() });
      this.audit(actor, { action: 'account.contact_added', entity: `Corporate account · ${account.name}`, entityId: account.id, accountId: account.id, newValue: `${cmd.name.trim()} (${cmd.role.trim() || 'contact'})` });
      return ok(undefined);
    });
  }

  createAgreement(
    actor: Actor,
    cmd: {
      accountId: Id; reference: string; name: string; effectiveFrom: ServiceDate; paymentModel: PaymentModel; allowance?: Allowance | undefined;
      billingFrequency: ServiceAgreement['billingFrequency']; billingBasis: ServiceAgreement['billingBasis']; idempotencyKey: string;
    },
  ): CommandResult<ServiceAgreement> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can create agreements.');
      const account = this.state.accounts.find((a) => a.id === cmd.accountId);
      if (!account) return fail('not_found', 'Corporate account not found.');
      if (!cmd.reference.trim()) return fail('agreement.reference_required', 'Enter the agreement reference.', 'reference');
      if (this.state.agreements.some((a) => a.reference.toLowerCase() === cmd.reference.trim().toLowerCase())) return fail('agreement.reference_taken', 'This reference is already used.', 'reference');
      if (!cmd.name.trim()) return fail('agreement.name_required', 'Enter a short name for the agreement.', 'name');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(cmd.effectiveFrom)) return fail('agreement.invalid_date', 'Choose the start date.', 'effectiveFrom');
      const err = this.validateTerms(cmd);
      if (err) return err;
      const agreement: ServiceAgreement = {
        id: this.id('ag'), accountId: account.id, reference: cmd.reference.trim(), name: cmd.name.trim(), effectiveFrom: cmd.effectiveFrom,
        paymentModel: cmd.paymentModel, allowance: cmd.paymentModel === 'SharedAllowance' ? cmd.allowance : undefined,
        billingFrequency: cmd.billingFrequency, billingBasis: cmd.billingBasis, termVersions: [],
      };
      this.state.agreements.push(agreement);
      this.audit(actor, { action: 'agreement.created', entity: `Service agreement · ${agreement.reference}`, entityId: agreement.id, accountId: account.id, newValue: this.describeTerms(agreement) });
      return ok(agreement);
    });
  }

  changeTerms(
    actor: Actor,
    cmd: {
      agreementId: Id; effectiveFrom: ServiceDate; paymentModel: PaymentModel; allowance?: Allowance | undefined;
      billingFrequency: ServiceAgreement['billingFrequency']; billingBasis: ServiceAgreement['billingBasis']; reason: string; idempotencyKey: string;
    },
  ): CommandResult<Terms> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can change agreement terms.');
      const agreement = this.state.agreements.find((a) => a.id === cmd.agreementId);
      if (!agreement) return fail('not_found', 'Service agreement not found.');
      if (!this.prospective(cmd.effectiveFrom)) return fail('terms.not_prospective', 'New terms must start after today. Past orders and invoices keep the terms they were created with.', 'effectiveFrom');
      if (this.termHistory(agreement).some((t) => t.effectiveFrom === cmd.effectiveFrom)) return fail('terms.date_taken', 'Terms already start on this date. Choose another date.', 'effectiveFrom');
      if (!cmd.reason.trim()) return fail('terms.reason_required', 'Enter the reason for the change.', 'reason');
      const err = this.validateTerms(cmd);
      if (err) return err;
      const before = this.termsOn(agreement, cmd.effectiveFrom);
      agreement.termVersions.push({
        id: this.id('trm'), effectiveFrom: cmd.effectiveFrom, paymentModel: cmd.paymentModel,
        allowance: cmd.paymentModel === 'SharedAllowance' ? cmd.allowance : undefined, billingFrequency: cmd.billingFrequency,
        billingBasis: cmd.billingBasis, recordedBy: actor.name, recordedAt: this.now, reason: cmd.reason.trim(),
      });
      const after = this.termsOn(agreement, cmd.effectiveFrom);
      this.audit(actor, {
        action: 'agreement.terms_changed', entity: `Service agreement · ${agreement.reference} · from ${cmd.effectiveFrom}`, entityId: agreement.id,
        accountId: agreement.accountId, oldValue: this.describeTerms(before), newValue: this.describeTerms(after), reason: cmd.reason.trim(),
      });
      return ok(after);
    });
  }

  createService(
    actor: Actor,
    cmd: {
      agreementId: Id; name: string; locationId: Id; operatingDays: number[];
      periods: { mealPeriod: ServiceSlot['mealPeriod']; cutoff: { dayOffset: number; time: string }; window: { from: string; to: string } }[];
      idempotencyKey: string;
    },
  ): CommandResult<CorporateService & { rules: ServiceRules }> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can add services.');
      const agreement = this.state.agreements.find((a) => a.id === cmd.agreementId);
      if (!agreement) return fail('not_found', 'Service agreement not found.');
      const account = must(this.state.accounts.find((a) => a.id === agreement.accountId));
      if (!account.locations.some((l) => l.id === cmd.locationId)) return fail('service.location_not_in_account', `Choose a location of ${account.name}.`, 'locationId');
      if (!cmd.name.trim()) return fail('service.name_required', 'Enter the service name.', 'name');
      if (cmd.periods.length === 0) return fail('service.no_periods', 'Add at least one meal period.', 'periods');
      if (new Set(cmd.periods.map((p) => p.mealPeriod)).size !== cmd.periods.length) return fail('service.duplicate_period', 'Each meal period can appear once.', 'periods');
      for (const p of cmd.periods) {
        if (!/^\d{2}:\d{2}$/.test(p.cutoff.time) || !/^\d{2}:\d{2}$/.test(p.window.from) || !/^\d{2}:\d{2}$/.test(p.window.to)) return fail('service.invalid_time', 'Enter times as HH:MM.', 'periods');
        if (p.window.to <= p.window.from) return fail('service.invalid_window', 'The serving window must end after it starts.', 'periods');
        if (p.cutoff.dayOffset === 0 && p.cutoff.time >= p.window.from) return fail('service.cutoff_after_service', `${MEAL_LABEL[p.mealPeriod]} cutoff must be before serving starts.`, 'periods');
      }
      if (cmd.operatingDays.length === 0) return fail('service.no_days', 'Choose at least one service day.', 'operatingDays');
      const service: CorporateService = {
        id: this.id('svc'), agreementId: agreement.id, name: cmd.name.trim(), noSelectionPolicy: 'NoMeal',
        operatingDays: [...cmd.operatingDays].sort(), closedDates: [], status: 'Draft', ruleVersions: [], suspensions: [],
      };
      this.state.services.push(service);
      for (const p of cmd.periods) {
        this.state.slots.push({ id: this.id('slot'), serviceId: service.id, locationId: cmd.locationId, mealPeriod: p.mealPeriod, cutoff: p.cutoff, window: p.window });
      }
      this.audit(actor, { action: 'service.created', entity: `Service · ${service.name}`, entityId: service.id, accountId: account.id, newValue: `Draft; ${cmd.periods.map((p) => MEAL_LABEL[p.mealPeriod]).join(', ')}; policy No meal` });
      return ok({ ...service, rules: this.rulesOn(service, this.today) });
    });
  }

  activateService(actor: Actor, cmd: { serviceId: Id; idempotencyKey: string }): CommandResult {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can activate a service.');
      const service = this.state.services.find((s) => s.id === cmd.serviceId);
      if (!service) return fail('not_found', 'Service not found.');
      if (service.status === 'Active') return fail('service.already_active', 'This service is already active.');
      const missing = this.readiness(service).filter((r) => !r.ok);
      if (missing.length) return fail('service.not_ready', `Before activating, configure: ${missing.map((m) => m.label.toLowerCase()).join(', ')}.`);
      service.status = 'Active';
      service.activatedAt = this.now;
      this.audit(actor, { action: 'service.activated', entity: `Service · ${service.name}`, entityId: service.id, accountId: this.agreementOf(service).accountId, oldValue: 'Draft', newValue: 'Active' });
      return ok(undefined);
    });
  }

  changeServiceRules(
    actor: Actor,
    cmd: {
      serviceId: Id; effectiveFrom: ServiceDate; operatingDays: number[]; noSelectionPolicy: NoSelectionPolicy; defaultItemId?: Id | undefined;
      cutoffs: Record<Id, { dayOffset: number; time: string }>; reason: string; idempotencyKey: string;
    },
  ): CommandResult<ServiceRules> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can change service rules.');
      const service = this.state.services.find((s) => s.id === cmd.serviceId);
      if (!service) return fail('not_found', 'Service not found.');
      if (!this.prospective(cmd.effectiveFrom)) return fail('rules.not_prospective', 'New rules must start after today. Dates already open keep their rules.', 'effectiveFrom');
      if (this.ruleHistory(service).some((r) => r.effectiveFrom === cmd.effectiveFrom)) return fail('rules.date_taken', 'Rules already start on this date. Choose another date.', 'effectiveFrom');
      if (cmd.operatingDays.length === 0) return fail('rules.no_days', 'Choose at least one service day.', 'operatingDays');
      if (cmd.noSelectionPolicy === 'DefaultMeal' && !cmd.defaultItemId) return fail('rules.default_meal_required', 'Choose the default meal.', 'defaultItemId');
      for (const [slotId, c] of Object.entries(cmd.cutoffs)) {
        const slot = this.state.slots.find((x) => x.id === slotId && x.serviceId === service.id);
        if (!slot) return fail('rules.unknown_period', 'A cutoff refers to a meal period outside this service.', 'cutoffs');
        if (!/^\d{2}:\d{2}$/.test(c.time)) return fail('rules.invalid_time', 'Enter times as HH:MM.', `cutoff-${slotId}`);
        if (c.dayOffset === 0 && c.time >= slot.window.from) return fail('rules.cutoff_after_service', `${MEAL_LABEL[slot.mealPeriod]} cutoff must be before serving starts.`, `cutoff-${slotId}`);
      }
      if (!cmd.reason.trim()) return fail('rules.reason_required', 'Enter the reason for the change.', 'reason');
      const before = this.rulesOn(service, cmd.effectiveFrom);
      service.ruleVersions.push({
        id: this.id('rul'), effectiveFrom: cmd.effectiveFrom, operatingDays: [...cmd.operatingDays].sort(), noSelectionPolicy: cmd.noSelectionPolicy,
        defaultItemId: cmd.noSelectionPolicy === 'DefaultMeal' ? cmd.defaultItemId : undefined, cutoffs: cmd.cutoffs,
        recordedBy: actor.name, recordedAt: this.now, reason: cmd.reason.trim(),
      });
      const after = this.rulesOn(service, cmd.effectiveFrom);
      this.audit(actor, {
        action: 'service.rules_changed', entity: `Service · ${service.name} · from ${cmd.effectiveFrom}`, entityId: service.id,
        accountId: this.agreementOf(service).accountId, oldValue: this.describeRules(before), newValue: this.describeRules(after), reason: cmd.reason.trim(),
      });
      return ok(after);
    });
  }

  /** Cancels active selections on dates that lose their service, with a notice to each employee (CMD-055, CMD-056). */
  private cancelForDates(service: CorporateService, dates: (d: ServiceDate) => boolean, why: string) {
    const slots = new Set(this.state.slots.filter((s) => s.serviceId === service.id).map((s) => s.id));
    let cancelled = 0;
    for (const sel of this.state.selections) {
      if (sel.cancelledAt || !slots.has(sel.slotId) || !dates(sel.serviceDate)) continue;
      sel.cancelledAt = this.now;
      sel.cancelReason = why;
      cancelled++;
      const slot = must(this.state.slots.find((x) => x.id === sel.slotId));
      this.notify(sel.employeeId, `There is no ${MEAL_LABEL[slot.mealPeriod].toLowerCase()} service on ${sel.serviceDate} (${why}). Your selection of ${this.item(sel.itemId).name} was cancelled.`);
    }
    return cancelled;
  }

  private finalizedIn(service: CorporateService, dates: (d: ServiceDate) => boolean) {
    const slots = new Set(this.state.slots.filter((s) => s.serviceId === service.id).map((s) => s.id));
    return this.state.snapshots.some((x) => slots.has(x.slotId) && dates(x.serviceDate));
  }

  addClosedDate(actor: Actor, cmd: { serviceId: Id; date: ServiceDate; reason: string; idempotencyKey: string }): CommandResult<{ cancelled: number }> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can close dates.');
      const service = this.state.services.find((s) => s.id === cmd.serviceId);
      if (!service) return fail('not_found', 'Service not found.');
      if (this.finalizedIn(service, (d) => d === cmd.date)) return fail('closed_date.finalized', 'This date is already finalized. Record an adjustment instead.', 'date');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(cmd.date) || cmd.date < this.today) return fail('closed_date.past', 'Choose today or a later date.', 'date');
      if (service.closedDates.some((c) => c.date === cmd.date)) return fail('closed_date.exists', 'This date is already closed.', 'date');
      if (!cmd.reason.trim()) return fail('closed_date.reason_required', 'Enter the reason, for example the holiday name.', 'reason');
      service.closedDates.push({ date: cmd.date, reason: cmd.reason.trim() });
      service.closedDates.sort((a, b) => a.date.localeCompare(b.date));
      const cancelled = this.cancelForDates(service, (d) => d === cmd.date, cmd.reason.trim());
      this.audit(actor, { action: 'service.date_closed', entity: `Service · ${service.name}`, entityId: service.id, accountId: this.agreementOf(service).accountId, newValue: `${cmd.date} closed; ${String(cancelled)} selections cancelled`, reason: cmd.reason.trim() });
      return ok({ cancelled });
    });
  }

  suspendService(actor: Actor, cmd: { serviceId: Id; from: ServiceDate; to: ServiceDate; reason: string; idempotencyKey: string }): CommandResult<{ cancelled: number }> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can suspend a service.');
      const service = this.state.services.find((s) => s.id === cmd.serviceId);
      if (!service) return fail('not_found', 'Service not found.');
      if (!cmd.reason.trim()) return fail('suspension.reason_required', 'Enter the reason for the suspension.', 'reason');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(cmd.from) || !/^\d{4}-\d{2}-\d{2}$/.test(cmd.to) || cmd.to < cmd.from) return fail('suspension.invalid_period', 'The end date must be on or after the start date.', 'to');
      const inRange = (d: ServiceDate) => cmd.from <= d && d <= cmd.to;
      if (this.finalizedIn(service, inRange)) return fail('suspension.finalized', 'The period includes a finalized date. Suspend from the next open date.', 'from');
      if (cmd.from < this.today) return fail('suspension.past', 'A suspension cannot start in the past.', 'from');
      const suspension = { id: this.id('sus'), from: cmd.from, to: cmd.to, reason: cmd.reason.trim(), by: actor.name, at: this.now };
      service.suspensions.push(suspension);
      const cancelled = this.cancelForDates(service, inRange, cmd.reason.trim());
      this.audit(actor, { action: 'service.suspended', entity: `Service · ${service.name}`, entityId: suspension.id, accountId: this.agreementOf(service).accountId, newValue: `${cmd.from} to ${cmd.to}; ${String(cancelled)} selections cancelled`, reason: suspension.reason });
      return ok({ cancelled });
    });
  }

  /* users and roles */

  listUsers(actor: Actor) {
    if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can manage users.');
    return ok([...this.state.users].sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || a.name.localeCompare(b.name)).map((u) => ({
      user: u,
      account: u.accountId ? this.state.accounts.find((a) => a.id === u.accountId) : undefined,
    })));
  }

  private validateScope(role: User['role'], accountId: Id | undefined, locationIds: Id[] | undefined) {
    if (role !== 'corporateAdmin') return null;
    const account = this.state.accounts.find((a) => a.id === accountId);
    if (!account) return fail('user.account_required', 'Choose the corporate account this admin manages.', 'accountId');
    if (!locationIds?.length) return fail('user.locations_required', 'Choose at least one permitted location.', 'locationIds');
    if (locationIds.some((l) => !account.locations.some((x) => x.id === l))) return fail('user.location_not_in_account', `Permitted locations must belong to ${account.name}.`, 'locationIds');
    return null;
  }

  inviteUser(actor: Actor, cmd: { name: string; phone: string; role: User['role']; accountId?: Id | undefined; locationIds?: Id[] | undefined; idempotencyKey: string }): CommandResult<User> {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can invite users.');
      if (!cmd.name.trim()) return fail('user.name_required', 'Enter the person\'s name.', 'name');
      if (!/^01[3-9]\d{8}$/.test(cmd.phone.trim())) return fail('user.phone_invalid', 'Enter an 11-digit mobile number that starts with 01.', 'phone');
      if (this.state.users.some((u) => u.phone === cmd.phone.trim()) || this.state.employees.some((e) => e.phone === cmd.phone.trim())) return fail('user.phone_taken', 'This mobile number already has a login. Each person signs in with their own number.', 'phone');
      const scopeErr = this.validateScope(cmd.role, cmd.accountId, cmd.locationIds);
      if (scopeErr) return scopeErr;
      const user: User = {
        id: this.id('usr'), name: cmd.name.trim(), phone: cmd.phone.trim(), role: cmd.role,
        accountId: cmd.role === 'corporateAdmin' ? cmd.accountId : undefined, locationIds: cmd.role === 'corporateAdmin' ? cmd.locationIds : undefined,
        status: 'Invited', invitedAt: this.now,
      };
      this.state.users.push(user);
      this.audit(actor, { action: 'user.invited', entity: `User · ${user.name}`, entityId: user.id, accountId: user.accountId, newValue: this.describeUserScope(user) });
      return ok(user);
    });
  }

  private describeUserScope(u: Pick<User, 'role' | 'accountId' | 'locationIds'>) {
    if (u.role !== 'corporateAdmin') return ROLE_TEXT[u.role];
    const account = this.state.accounts.find((a) => a.id === u.accountId);
    const locs = (u.locationIds ?? []).map((l) => account?.locations.find((x) => x.id === l)?.name ?? l).join(', ');
    return `${ROLE_TEXT[u.role]} · ${account?.name ?? ''} · ${locs}`;
  }

  updateUser(actor: Actor, cmd: { userId: Id; role?: User['role'] | undefined; accountId?: Id | undefined; locationIds?: Id[] | undefined; idempotencyKey: string }): CommandResult {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can change roles.');
      const user = this.state.users.find((u) => u.id === cmd.userId);
      if (!user) return fail('not_found', 'User not found.');
      if (user.id === actor.userId && cmd.role && cmd.role !== user.role) return fail('user.self', 'You cannot change your own role. Ask another catering admin.');
      const role = cmd.role ?? user.role;
      const accountId = role === 'corporateAdmin' ? cmd.accountId ?? user.accountId : undefined;
      const locationIds = role === 'corporateAdmin' ? cmd.locationIds ?? user.locationIds : undefined;
      const scopeErr = this.validateScope(role, accountId, locationIds);
      if (scopeErr) return scopeErr;
      const before = { role: user.role, accountId: user.accountId, locationIds: user.locationIds };
      user.role = role;
      user.accountId = accountId;
      user.locationIds = locationIds;
      const roleChanged = before.role !== role;
      this.audit(actor, {
        action: roleChanged ? 'user.role_changed' : 'user.scope_changed', entity: `User · ${user.name}`, entityId: user.id, accountId: accountId ?? before.accountId,
        oldValue: roleChanged ? ROLE_TEXT[before.role] : this.describeUserScope(before), newValue: roleChanged ? ROLE_TEXT[role] : this.describeUserScope(user),
      });
      return ok(undefined);
    });
  }

  setUserStatus(actor: Actor, cmd: { userId: Id; status: Exclude<UserStatus, 'Invited'>; idempotencyKey: string }): CommandResult {
    return this.once(actor, cmd.idempotencyKey, () => {
      if (!this.requireCateringAdmin(actor)) return fail('forbidden', 'Only a catering admin can change user access.');
      const user = this.state.users.find((u) => u.id === cmd.userId);
      if (!user) return fail('not_found', 'User not found.');
      if (user.id === actor.userId) return fail('user.self', 'You cannot deactivate your own account. Ask another catering admin.');
      if (user.status === cmd.status) return fail('user.no_change', `This user is already ${cmd.status.toLowerCase()}.`);
      const old = user.status;
      user.status = cmd.status;
      this.audit(actor, { action: cmd.status === 'Deactivated' ? 'user.deactivated' : 'user.reactivated', entity: `User · ${user.name}`, entityId: user.id, accountId: user.accountId, oldValue: old, newValue: cmd.status });
      return ok(undefined);
    });
  }

  /* ---------------- audit ---------------- */

  auditLog(actor: Actor, q: { query?: string | undefined; page: number; pageSize: number }) {
    if (actor.role === 'employee' || actor.role === 'kitchen') return fail('forbidden', 'You cannot view the audit log.');
    const text = q.query?.trim().toLowerCase();
    const all = this.state.audit
      .filter((a) => actor.role !== 'corporateAdmin' || a.accountId === actor.accountId)
      .filter((a) => !text || `${a.action} ${a.entity} ${a.actorName} ${a.reason ?? ''} ${a.newValue ?? ''}`.toLowerCase().includes(text))
      .slice()
      .reverse();
    const start = (q.page - 1) * q.pageSize;
    return ok({ rows: all.slice(start, start + q.pageSize), total: all.length });
  }
}
