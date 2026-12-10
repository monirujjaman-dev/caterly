/*
 * Contract types shared by the UI and the in-browser mock server.
 * Names follow docs/architecture/ubiquitous-language.md.
 * Money is carried as integer minor units (poisha) so the mock never uses floats;
 * the .NET API will carry decimals. The UI only formats what the server returns.
 */

export type Id = string;
/** Business date in the service timezone, `YYYY-MM-DD`. */
export type ServiceDate = string;
/** UTC instant, epoch milliseconds. */
export type Instant = number;
export type Minor = number;

export type MealPeriod = 'breakfast' | 'lunch' | 'snacks' | 'dinner';
export type PaymentModel = 'CompanyFunded' | 'EmployeeFunded' | 'SharedAllowance';
export type NoSelectionPolicy = 'NoMeal' | 'DefaultMeal' | 'AdministratorAssignment';
export type SelectionOrigin = 'Employee' | 'Administrator' | 'Automatic';
export type EmploymentStatus = 'Active' | 'Inactive' | 'Suspended';

export type Role = 'cateringAdmin' | 'operator' | 'kitchen' | 'finance' | 'corporateAdmin' | 'employee';

export interface Actor {
  userId: Id;
  name: string;
  role: Role;
  /** Corporate admins and employees are bound to one corporate account (CMD-014). */
  accountId?: Id | undefined;
  /** Corporate admins act only within permitted locations (CMD-014). */
  locationIds?: Id[] | undefined;
  employeeId?: Id | undefined;
}

export interface Tenant {
  id: Id;
  name: string;
  timezone: string;
}

export interface CorporateAccount {
  id: Id;
  tenantId: Id;
  name: string;
  locations: Location[];
  departments: Department[];
  contacts: Contact[];
}

export interface Contact {
  id: Id;
  name: string;
  phone: string;
  role: string;
}

export interface Location {
  id: Id;
  accountId: Id;
  name: string;
  address: string;
}

export interface Department {
  id: Id;
  name: string;
}

export type Allowance = { kind: 'fixed'; amount: Minor } | { kind: 'percent'; percent: number };

export interface ServiceAgreement {
  id: Id;
  accountId: Id;
  reference: string;
  name: string;
  effectiveFrom: ServiceDate;
  effectiveTo?: ServiceDate | undefined;
  paymentModel: PaymentModel;
  allowance?: Allowance | undefined;
  billingFrequency: 'Monthly' | 'Weekly' | 'Daily';
  billingBasis: 'FinalizedQuantity' | 'DeliveredQuantity';
  /** Later terms, each in force from its date (CMD-009). The fields above are version 1. */
  termVersions: TermVersion[];
}

/** Commercial terms in force from a date. */
export interface Terms {
  version: number;
  effectiveFrom: ServiceDate;
  paymentModel: PaymentModel;
  allowance?: Allowance | undefined;
  billingFrequency: ServiceAgreement['billingFrequency'];
  billingBasis: ServiceAgreement['billingBasis'];
  recordedBy?: string | undefined;
  recordedAt?: Instant | undefined;
  reason?: string | undefined;
}

export type TermVersion = Omit<Terms, 'version'> & { id: Id; recordedBy: string; recordedAt: Instant; reason: string };

export interface CorporateService {
  id: Id;
  agreementId: Id;
  name: string;
  noSelectionPolicy: NoSelectionPolicy;
  defaultItemId?: Id | undefined;
  /** Sunday = 0 … Saturday = 6, in the service timezone. */
  operatingDays: number[];
  closedDates: { date: ServiceDate; reason: string }[];
  status: 'Draft' | 'Active';
  activatedAt?: Instant | undefined;
  /** Later service rules, each in force from its date (CMD-007, CMD-009). The fields above are version 1. */
  ruleVersions: RuleVersion[];
  suspensions: Suspension[];
}

/** Service rules in force from a date. */
export interface ServiceRules {
  version: number;
  effectiveFrom: ServiceDate;
  operatingDays: number[];
  noSelectionPolicy: NoSelectionPolicy;
  defaultItemId?: Id | undefined;
  /** Cutoff overrides per slot; slots not listed keep their configured cutoff. */
  cutoffs: Record<Id, { dayOffset: number; time: string }>;
  recordedBy?: string | undefined;
  recordedAt?: Instant | undefined;
  reason?: string | undefined;
}

export type RuleVersion = Omit<ServiceRules, 'version'> & { id: Id; recordedBy: string; recordedAt: Instant; reason: string };

/** A time-boxed pause of a service, with a reason (CMD-053). */
export interface Suspension {
  id: Id;
  from: ServiceDate;
  to: ServiceDate;
  reason: string;
  by: string;
  at: Instant;
}

export type UserStatus = 'Invited' | 'Active' | 'Deactivated';

/** A person who signs in individually (CMD-020). Employees sign in through their employee record. */
export interface User {
  id: Id;
  name: string;
  phone: string;
  role: Exclude<Role, 'employee'>;
  accountId?: Id | undefined;
  locationIds?: Id[] | undefined;
  status: UserStatus;
  invitedAt: Instant;
}

/** One meal period of a service at one location, with its cutoff rule. */
export interface ServiceSlot {
  id: Id;
  serviceId: Id;
  locationId: Id;
  mealPeriod: MealPeriod;
  /** Cutoff = local `time` on (service date + dayOffset). dayOffset ≤ 0. */
  cutoff: { dayOffset: number; time: string };
  window: { from: string; to: string };
}

export interface MenuItem {
  id: Id;
  name: string;
  description: string;
  tags: string[];
}

export interface PublishedItem {
  itemId: Id;
  price: Minor;
  /** null = no quantity control (CMD-024). */
  capacity: number | null;
  unavailable?: { at: Instant; by: string; reason: string } | undefined;
}

export interface MenuPublication {
  id: Id;
  slotId: Id;
  serviceDate: ServiceDate;
  items: PublishedItem[];
  publishedAt: Instant;
  publishedBy: string;
}

export interface Eligibility {
  serviceId: Id;
  mealPeriods: MealPeriod[];
  from: ServiceDate;
  to?: ServiceDate | undefined;
}

export interface Employee {
  id: Id;
  accountId: Id;
  code: string;
  name: string;
  phone: string;
  departmentId?: Id | undefined;
  locationId: Id;
  status: EmploymentStatus;
  statusEffectiveFrom: ServiceDate;
  eligibility: Eligibility[];
}

export interface MealSelection {
  id: Id;
  employeeId: Id;
  slotId: Id;
  serviceDate: ServiceDate;
  itemId: Id;
  origin: SelectionOrigin;
  actorName: string;
  at: Instant;
  cancelledAt?: Instant | undefined;
  cancelReason?: string | undefined;
}

export interface SnapshotLine {
  employeeId: Id;
  itemId: Id;
  origin: SelectionOrigin;
  gross: Minor;
  company: Minor;
  employee: Minor;
}

export interface FinalizedSnapshot {
  id: Id;
  slotId: Id;
  serviceDate: ServiceDate;
  version: number;
  createdAt: Instant;
  createdBy: string;
  policy: NoSelectionPolicy;
  lines: SnapshotLine[];
  /** Employees the policy could not serve (e.g. default meal sold out). */
  unserved: { employeeId: Id; reason: string }[];
}

export interface Adjustment {
  id: Id;
  slotId: Id;
  serviceDate: ServiceDate;
  itemId: Id;
  delta: number;
  reason: string;
  actorName: string;
  at: Instant;
}

export type FulfilmentStage = 'planned' | 'prepared' | 'dispatched' | 'delivered';

export interface FulfilmentRecord {
  slotId: Id;
  serviceDate: ServiceDate;
  /** Per item and stage; absent = not recorded yet. */
  quantities: Record<Id, Partial<Record<FulfilmentStage, number>>>;
  discrepancies: { id: Id; itemId: Id; kind: 'Shortage' | 'Rejected'; quantity: number; note: string; actorName: string; at: Instant }[];
  recordedAt: Partial<Record<FulfilmentStage, Instant>>;
}

export interface InvoiceLine {
  serviceDate: ServiceDate;
  locationName: string;
  mealPeriod: MealPeriod;
  quantity: number;
  gross: Minor;
  companyShare: Minor;
  employeeShare: Minor;
}

export type InvoiceStatus = 'Draft' | 'Issued' | 'Void';
export type InvoicePaymentStatus = 'Unpaid' | 'PartiallyPaid' | 'Paid';

export interface Invoice {
  id: Id;
  number: string;
  accountId: Id;
  agreementId: Id;
  periodFrom: ServiceDate;
  periodTo: ServiceDate;
  status: InvoiceStatus;
  lines: InvoiceLine[];
  adjustments: { description: string; amount: Minor }[];
  totalGross: Minor;
  totalCompany: Minor;
  totalEmployee: Minor;
  createdAt: Instant;
  issuedAt?: Instant | undefined;
  issuedBy?: string | undefined;
}

export interface Payment {
  id: Id;
  invoiceId: Id;
  amount: Minor;
  receivedOn: ServiceDate;
  reference: string;
  recordedBy: string;
  at: Instant;
}

export interface InvoiceDispute {
  id: Id;
  invoiceId: Id;
  amount: Minor;
  reason: string;
  owner: string;
  status: 'Open' | 'Resolved';
  history: { at: Instant; actorName: string; note: string }[];
}

export interface ContributionSettlement {
  id: Id;
  employeeId: Id;
  month: string; // YYYY-MM
  amount: Minor;
  reference: string;
  recordedBy: string;
  at: Instant;
}

export interface AuditEntry {
  id: Id;
  at: Instant;
  actorName: string;
  actorRole: Role | 'system';
  action: string;
  entity: string;
  entityId: Id;
  accountId?: Id | undefined;
  oldValue?: string | undefined;
  newValue?: string | undefined;
  reason?: string | undefined;
}

export interface Notice {
  id: Id;
  employeeId: Id;
  at: Instant;
  message: string;
  read: boolean;
}

export interface DbState {
  schema: number;
  now: Instant;
  tenant: Tenant;
  accounts: CorporateAccount[];
  agreements: ServiceAgreement[];
  services: CorporateService[];
  slots: ServiceSlot[];
  items: MenuItem[];
  publications: MenuPublication[];
  employees: Employee[];
  selections: MealSelection[];
  snapshots: FinalizedSnapshot[];
  adjustments: Adjustment[];
  fulfilment: FulfilmentRecord[];
  invoices: Invoice[];
  payments: Payment[];
  disputes: InvoiceDispute[];
  settlements: ContributionSettlement[];
  audit: AuditEntry[];
  notices: Notice[];
  users: User[];
  processedKeys: Record<string, string>;
  seq: number;
}

/* ---------- Derived views returned by queries ---------- */

export type PeriodState = 'NoService' | 'NotPublished' | 'Open' | 'Locked' | 'Finalized';

export interface Share {
  gross: Minor;
  company: Minor;
  employee: Minor;
}

export interface PeriodSummary {
  slot: ServiceSlot;
  service: CorporateService;
  agreement: ServiceAgreement;
  account: CorporateAccount;
  location: Location;
  serviceDate: ServiceDate;
  /** The service rules and commercial terms in force on this service date. */
  rules: ServiceRules;
  terms: Terms;
  state: PeriodState;
  closedReason?: string | undefined;
  cutoffAt: Instant;
  eligibleCount: number;
  selectedCount: number;
  notSelectedCount: number;
  capacityTotal: number | null;
  items: {
    item: MenuItem;
    published: PublishedItem;
    selected: number;
    finalized: number | null;
    adjustment: number;
    remaining: number | null;
  }[];
  snapshot?: FinalizedSnapshot | undefined;
  ladder: Record<'selected' | 'finalized' | FulfilmentStage | 'billed', number | null>;
  discrepancyCount: number;
}

export type CommandResult<T = void> =
  | { ok: true; value: T }
  | { ok: false; code: string; message: string; field?: string | undefined };
