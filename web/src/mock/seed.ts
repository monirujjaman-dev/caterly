import type { Actor, DbState, Employee, InvoiceLine, ServiceDate, ServiceSlot } from '../api/types';
import { addDays, datesBetween, dayOfWeek, dhakaInstant } from '../lib/time';
import { MockServer } from './server';
import { must } from '../lib/util';

/*
 * Demo data. Every company and person here is fictional. The history before the demo date
 * is produced by replaying commands through MockServer, so it obeys the same rules the demo
 * enforces (eligibility, capacity, cutoff, finalization, fulfilment order).
 */

export const DEMO = {
  /** Sunday 29 Nov 2026, a working day in Dhaka. */
  date: '2026-11-29',
  start: dhakaInstant('2026-11-29', '09:20'),
  historyFrom: '2026-11-15',
  publishedTo: '2026-12-06',
};

export const SEED_IDS = {
  tenant: 't-ranna',
  nodi: 'acc-nodi',
  padma: 'acc-padma',
  banani: 'loc-banani',
  gulshan: 'loc-gulshan',
  tejgaon: 'loc-tejgaon',
  agreementNodi: 'ag-nodi',
  agreementPadma: 'ag-padma',
  svcBanani: 'svc-banani',
  svcGulshan: 'svc-gulshan',
  svcTejgaon: 'svc-tejgaon',
  slotBananiLunch: 'slot-banani-lunch',
  slotBananiSnacks: 'slot-banani-snacks',
  slotGulshanLunch: 'slot-gulshan-lunch',
  slotTejgaonBreakfast: 'slot-tejgaon-breakfast',
  slotTejgaonLunch: 'slot-tejgaon-lunch',
  itemBiryani: 'item-biryani',
  itemKhichuri: 'item-khichuri',
  itemFish: 'item-fish',
  itemTehari: 'item-tehari',
  itemDal: 'item-dal',
  itemSingara: 'item-singara',
  itemRoll: 'item-roll',
  itemFruit: 'item-fruit',
  itemParatha: 'item-paratha',
  itemRuti: 'item-ruti',
  empFarhana: 'emp-ns-0117',
  empSuspended: 'emp-ns-0158',
  empNotSnacksEligible: 'emp-ns-0102',
} as const;
const S = SEED_IDS;

export const PERSONAS = {
  cateringAdmin: {
    userId: 'u-mahmuda', name: 'Mahmuda Khanam', role: 'cateringAdmin', title: 'Catering admin',
    description: 'Ranna Ghor Catering. Corporate accounts, agreements and their terms, services, users and roles.', home: '/setup',
  },
  operator: {
    userId: 'u-shirin', name: 'Shirin Akter', role: 'operator', title: 'Catering operator',
    description: 'Ranna Ghor Catering. Publishes menus, watches cutoff, finalizes and adjusts.', home: '/ops',
  },
  kitchen: {
    userId: 'u-jamal', name: 'Jamal Uddin', role: 'kitchen', title: 'Kitchen and dispatch',
    description: 'Works from finalized quantities. Records planned, prepared, dispatched and delivered.', home: '/kitchen',
  },
  finance: {
    userId: 'u-kamrul', name: 'Kamrul Islam', role: 'finance', title: 'Finance',
    description: 'Invoices from the billing basis, payments, disputes and employee contributions.', home: '/finance',
  },
  corporateAdmin: {
    userId: 'u-tanvir', name: 'Tanvir Hossain', role: 'corporateAdmin', title: 'Corporate admin',
    description: 'Nodi Software Ltd, Banani HQ and Gulshan Annex. Employees, eligibility, selections.',
    accountId: S.nodi, locationIds: [S.banani, S.gulshan], home: '/admin',
  },
  employee: {
    userId: 'u-farhana', name: 'Farhana Akter', role: 'employee', title: 'Employee',
    description: 'Nodi Software Ltd, Banani HQ. Picks lunch and snacks on her phone before cutoff.',
    accountId: S.nodi, employeeId: S.empFarhana, home: '/me',
  },
} satisfies Record<string, Actor & { title: string; description: string; home: string }>;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = [
  'Arif', 'Nusrat', 'Rakib', 'Sadia', 'Imran', 'Tahmina', 'Mahmud', 'Sumaiya', 'Rashed', 'Jannatul', 'Sabbir', 'Mehjabin',
  'Tanjim', 'Rumana', 'Fahim', 'Afroza', 'Shakil', 'Nasrin', 'Rifat', 'Lamia', 'Zahid', 'Shirin', 'Habib', 'Moushumi',
  'Asif', 'Tania', 'Rony', 'Sharmin', 'Nayeem', 'Faria', 'Sohel', 'Anika', 'Monir', 'Rehana', 'Kawsar', 'Dilruba',
  'Shuvo', 'Ishrat', 'Mizanur', 'Popy', 'Tareq', 'Sanjida', 'Jubayer', 'Mahfuza', 'Hasan', 'Nadia', 'Rubel', 'Farzana',
];
const LAST = [
  'Rahman', 'Hossain', 'Islam', 'Ahmed', 'Chowdhury', 'Akter', 'Khan', 'Sarkar', 'Uddin', 'Begum', 'Miah', 'Talukder',
  'Das', 'Roy', 'Biswas', 'Karim', 'Haque', 'Alam', 'Siddique', 'Mollah', 'Sheikh', 'Bhuiyan', 'Paul', 'Kabir',
];

function baseState(): DbState {
  const operatingNodi = [0, 1, 2, 3, 4];
  const operatingPadma = [6, 0, 1, 2, 3, 4];
  const closed = [{ date: '2026-12-16', reason: 'Victory Day' }];
  const active = { status: 'Active' as const, activatedAt: dhakaInstant('2026-07-01', '09:00'), ruleVersions: [], suspensions: [] };
  return {
    schema: 2,
    now: DEMO.start,
    tenant: { id: S.tenant, name: 'Ranna Ghor Catering', timezone: 'Asia/Dhaka' },
    accounts: [
      {
        id: S.nodi, tenantId: S.tenant, name: 'Nodi Software Ltd',
        locations: [
          { id: S.banani, accountId: S.nodi, name: 'Banani HQ', address: 'House 52, Road 11, Banani, Dhaka 1213' },
          { id: S.gulshan, accountId: S.nodi, name: 'Gulshan Annex', address: 'Plot 7, Gulshan Avenue, Dhaka 1212' },
        ],
        departments: [
          { id: 'dep-eng', name: 'Engineering' }, { id: 'dep-prod', name: 'Product' }, { id: 'dep-sales', name: 'Sales' },
          { id: 'dep-fa', name: 'Finance and admin' }, { id: 'dep-sup', name: 'Customer support' },
        ],
        contacts: [{ id: 'con-nodi-1', name: 'Tanvir Hossain', phone: '01711000101', role: 'Admin manager' }],
      },
      {
        id: S.padma, tenantId: S.tenant, name: 'Padma Knitwear Ltd',
        locations: [{ id: S.tejgaon, accountId: S.padma, name: 'Tejgaon Plant', address: '214 Tejgaon Industrial Area, Dhaka 1208' }],
        departments: [
          { id: 'dep-cut', name: 'Cutting' }, { id: 'dep-sew', name: 'Sewing' }, { id: 'dep-qa', name: 'Quality' }, { id: 'dep-adm', name: 'Admin' },
        ],
        contacts: [{ id: 'con-padma-1', name: 'Nargis Parvin', phone: '01811000201', role: 'HR and admin' }],
      },
    ],
    agreements: [
      {
        id: S.agreementNodi, accountId: S.nodi, reference: 'SA-2026-014', name: 'Office lunch and snacks',
        effectiveFrom: '2026-07-01', paymentModel: 'SharedAllowance', allowance: { kind: 'fixed', amount: 120_00 },
        billingFrequency: 'Monthly', billingBasis: 'FinalizedQuantity', termVersions: [],
      },
      {
        id: S.agreementPadma, accountId: S.padma, reference: 'SA-2026-009', name: 'Factory breakfast and lunch',
        effectiveFrom: '2026-03-01', paymentModel: 'CompanyFunded', billingFrequency: 'Monthly', billingBasis: 'DeliveredQuantity', termVersions: [],
      },
    ],
    services: [
      { id: S.svcBanani, agreementId: S.agreementNodi, name: 'Banani HQ meals', noSelectionPolicy: 'NoMeal', operatingDays: operatingNodi, closedDates: closed, ...active },
      { id: S.svcGulshan, agreementId: S.agreementNodi, name: 'Gulshan Annex lunch', noSelectionPolicy: 'AdministratorAssignment', operatingDays: operatingNodi, closedDates: closed, ...active },
      { id: S.svcTejgaon, agreementId: S.agreementPadma, name: 'Tejgaon Plant meals', noSelectionPolicy: 'DefaultMeal', defaultItemId: S.itemKhichuri, operatingDays: operatingPadma, closedDates: closed, ...active },
    ],
    slots: [
      { id: S.slotBananiLunch, serviceId: S.svcBanani, locationId: S.banani, mealPeriod: 'lunch', cutoff: { dayOffset: 0, time: '10:00' }, window: { from: '13:00', to: '14:00' } },
      { id: S.slotBananiSnacks, serviceId: S.svcBanani, locationId: S.banani, mealPeriod: 'snacks', cutoff: { dayOffset: 0, time: '14:00' }, window: { from: '16:30', to: '17:00' } },
      { id: S.slotGulshanLunch, serviceId: S.svcGulshan, locationId: S.gulshan, mealPeriod: 'lunch', cutoff: { dayOffset: 0, time: '10:30' }, window: { from: '13:00', to: '14:00' } },
      { id: S.slotTejgaonBreakfast, serviceId: S.svcTejgaon, locationId: S.tejgaon, mealPeriod: 'breakfast', cutoff: { dayOffset: -1, time: '20:00' }, window: { from: '07:30', to: '08:30' } },
      { id: S.slotTejgaonLunch, serviceId: S.svcTejgaon, locationId: S.tejgaon, mealPeriod: 'lunch', cutoff: { dayOffset: 0, time: '09:00' }, window: { from: '12:30', to: '13:30' } },
    ],
    items: [
      { id: S.itemBiryani, name: 'Chicken biryani', description: 'Kacchi-style rice, chicken, potato and boiled egg', tags: ['Chicken'] },
      { id: S.itemKhichuri, name: 'Vegetable khichuri with egg', description: 'Moong dal khichuri, mixed vegetables, fried egg', tags: ['Egg'] },
      { id: S.itemFish, name: 'Rui fish curry with rice', description: 'Rui in mustard curry, plain rice, dal', tags: ['Fish'] },
      { id: S.itemTehari, name: 'Beef tehari', description: 'Spiced rice with beef and green chilli', tags: ['Beef'] },
      { id: S.itemDal, name: 'Rice, dal and seasonal vegetables', description: 'Plain rice, masoor dal, two vegetable dishes', tags: ['Vegetarian'] },
      { id: S.itemSingara, name: 'Singara and tea', description: 'Two potato singaras, milk tea', tags: ['Vegetarian'] },
      { id: S.itemRoll, name: 'Chicken roll and tea', description: 'Paratha roll with chicken tikka, milk tea', tags: ['Chicken'] },
      { id: S.itemFruit, name: 'Seasonal fruit cup', description: 'Guava, papaya, banana and orange', tags: ['Vegetarian'] },
      { id: S.itemParatha, name: 'Paratha, egg and dal', description: 'Two parathas, egg omelette, dal', tags: ['Egg'] },
      { id: S.itemRuti, name: 'Ruti with mixed vegetables', description: 'Three hand-made rutis, mixed vegetable bhaji', tags: ['Vegetarian'] },
    ],
    publications: [],
    employees: [],
    selections: [],
    snapshots: [],
    adjustments: [],
    fulfilment: [],
    invoices: [],
    payments: [],
    disputes: [],
    settlements: [],
    audit: [],
    notices: [],
    users: [],
    processedKeys: {},
    seq: 1000,
  };
}

type MenuRow = { itemId: string; price: number; capacity: number | null };
const MENU_TABLE: Record<string, MenuRow[]> = {
  [S.slotBananiLunch]: [
    { itemId: S.itemBiryani, price: 220_00, capacity: 30 },
    { itemId: S.itemFish, price: 200_00, capacity: 30 },
    { itemId: S.itemKhichuri, price: 160_00, capacity: null },
    { itemId: S.itemTehari, price: 240_00, capacity: 20 },
  ],
  [S.slotBananiSnacks]: [
    { itemId: S.itemSingara, price: 50_00, capacity: null },
    { itemId: S.itemRoll, price: 80_00, capacity: 25 },
    { itemId: S.itemFruit, price: 90_00, capacity: 20 },
  ],
  [S.slotGulshanLunch]: [
    { itemId: S.itemBiryani, price: 220_00, capacity: 20 },
    { itemId: S.itemFish, price: 200_00, capacity: 15 },
    { itemId: S.itemDal, price: 140_00, capacity: null },
  ],
  [S.slotTejgaonBreakfast]: [
    { itemId: S.itemParatha, price: 70_00, capacity: null },
    { itemId: S.itemRuti, price: 60_00, capacity: null },
  ],
  [S.slotTejgaonLunch]: [
    { itemId: S.itemKhichuri, price: 120_00, capacity: null },
    { itemId: S.itemFish, price: 150_00, capacity: 40 },
    { itemId: S.itemDal, price: 100_00, capacity: null },
  ],
};

function menuFor(slotId: string): MenuRow[] {
  const m = MENU_TABLE[slotId];
  if (!m) throw new Error(`No demo menu for ${slotId}`);
  return m;
}

function makeEmployees(state: DbState, rand: () => number) {
  const used = new Set<string>();
  const name = () => {
    for (;;) {
      const n = `${String(FIRST[Math.floor(rand() * FIRST.length)])} ${String(LAST[Math.floor(rand() * LAST.length)])}`;
      if (!used.has(n)) { used.add(n); return n; }
    }
  };
  const phone = () => `01${String([3, 5, 6, 7, 8, 9][Math.floor(rand() * 6)])}${String(Math.floor(rand() * 1e8)).padStart(8, '0')}`;
  const add = (e: Omit<Employee, 'phone'> & { phone?: string | undefined }) => state.employees.push({ ...e, phone: e.phone ?? phone() });

  const nodiDeps = ['dep-eng', 'dep-eng', 'dep-eng', 'dep-prod', 'dep-sales', 'dep-fa', 'dep-sup', 'dep-sup'];
  // Banani HQ: NS-0101 … NS-0164
  for (let i = 1; i <= 64; i++) {
    const code = `NS-${String(100 + i).padStart(4, '0')}`;
    const id = `emp-${code.toLowerCase()}`;
    const isFarhana = id === S.empFarhana;
    const snacks = isFarhana || (id !== S.empNotSnacksEligible && rand() > 0.2);
    add({
      id, accountId: S.nodi, code, name: isFarhana ? 'Farhana Akter' : name(),
      phone: isFarhana ? '01712345117' : undefined,
      departmentId: isFarhana ? 'dep-prod' : nodiDeps[Math.floor(rand() * nodiDeps.length)],
      locationId: S.banani,
      status: id === S.empSuspended ? 'Suspended' : 'Active',
      statusEffectiveFrom: id === S.empSuspended ? '2026-11-20' : '2026-07-01',
      eligibility: [{ serviceId: S.svcBanani, mealPeriods: snacks ? ['lunch', 'snacks'] : ['lunch'], from: '2026-07-01' }],
    });
  }
  // Gulshan Annex: NS-0201 … NS-0226
  for (let i = 1; i <= 26; i++) {
    const code = `NS-${String(200 + i).padStart(4, '0')}`;
    add({
      id: `emp-${code.toLowerCase()}`, accountId: S.nodi, code, name: name(),
      departmentId: ['dep-sales', 'dep-sup', 'dep-sup'][Math.floor(rand() * 3)], locationId: S.gulshan,
      status: 'Active', statusEffectiveFrom: '2026-07-01',
      eligibility: [{ serviceId: S.svcGulshan, mealPeriods: ['lunch'], from: '2026-07-01' }],
    });
  }
  // Tejgaon Plant: PK-1001 … PK-1080
  const padmaDeps = ['dep-cut', 'dep-sew', 'dep-sew', 'dep-sew', 'dep-qa', 'dep-adm'];
  for (let i = 1; i <= 80; i++) {
    const code = `PK-${String(1000 + i)}`;
    add({
      id: `emp-${code.toLowerCase()}`, accountId: S.padma, code, name: name(),
      departmentId: padmaDeps[Math.floor(rand() * padmaDeps.length)], locationId: S.tejgaon,
      status: 'Active', statusEffectiveFrom: '2026-03-01',
      eligibility: [{ serviceId: S.svcTejgaon, mealPeriods: ['breakfast', 'lunch'], from: '2026-03-01' }],
    });
  }
}

const SYSTEM_OPERATOR: Actor = PERSONAS.operator;
const SYSTEM_KITCHEN: Actor = PERSONAS.kitchen;

function pickItem(slotId: string, rand: () => number): string {
  const menu = menuFor(slotId);
  const weights = menu.map((m) => (m.capacity ? 1.4 : 1));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < menu.length; i++) {
    r -= must(weights[i]);
    if (r <= 0) return must(menu[i]).itemId;
  }
  return must(menu[0]).itemId;
}

/** Employees make selections for a period at a time before cutoff. */
function simulateSelections(server: MockServer, slot: ServiceSlot, date: ServiceDate, fill: number, rand: () => number, adminShare = 0.06) {
  const ctx = server.ctx(slot.id);
  const cutoff = server.cutoffAt(slot, date);
  server.setNow(cutoff - 3 * 60 * 60 * 1000);
  const candidates = server.state.employees.filter((e) => e.locationId === slot.locationId);
  const admin: Actor = ctx.account.id === S.nodi ? PERSONAS.corporateAdmin : { userId: 'u-padma-admin', name: 'Nargis Parvin', role: 'corporateAdmin', accountId: S.padma, locationIds: [S.tejgaon] };
  let n = 0;
  for (const e of candidates) {
    if (rand() > fill) continue;
    const byAdmin = rand() < adminShare;
    const actor: Actor = byAdmin ? admin : { userId: `u-${e.id}`, name: e.name, role: 'employee', accountId: e.accountId, employeeId: e.id };
    let itemId = pickItem(slot.id, rand);
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = server.selectMeal(actor, { employeeId: e.id, slotId: slot.id, serviceDate: date, itemId, idempotencyKey: `seed-${slot.id}-${date}-${e.id}-${String(attempt)}` });
      if (r.ok || (r.code !== 'selection.capacity_reached')) break;
      itemId = pickItem(slot.id, rand);
    }
    n++;
  }
  return n;
}

function completeHistory(server: MockServer, slot: ServiceSlot, date: ServiceDate, rand: () => number, opts: { deliver: boolean }) {
  const cutoff = server.cutoffAt(slot, date);
  server.setNow(cutoff + 12 * 60 * 1000);
  const f = server.finalize(SYSTEM_OPERATOR, { slotId: slot.id, serviceDate: date, idempotencyKey: `seed-fin-${slot.id}-${date}` });
  if (!f.ok) return;
  const sum = server.periodSummary(SYSTEM_OPERATOR, slot.id, date);
  if (!sum.ok) return;
  const finalized: Record<string, number> = {};
  for (const i of sum.value.items) finalized[i.item.id] = i.finalized ?? 0;
  const windowStart = dhakaInstant(date, slot.window.from);
  const stages = [
    { stage: 'planned', at: cutoff + 30 * 60_000 },
    { stage: 'prepared', at: windowStart - 90 * 60_000 },
    { stage: 'dispatched', at: windowStart - 45 * 60_000 },
    { stage: 'delivered', at: windowStart - 5 * 60_000 },
  ] as const;
  for (const { stage, at } of stages) {
    if (!opts.deliver && stage === 'delivered') break;
    server.setNow(at);
    const q: Record<string, number> = { ...finalized };
    const at0 = (r: Record<string, number>, k: string) => r[k] ?? 0;
    if (stage === 'delivered') {
      for (const id of Object.keys(q)) if (rand() < 0.15 && at0(q, id) > 2) q[id] = at0(q, id) - 1;
    }
    server.recordFulfilment(SYSTEM_KITCHEN, { slotId: slot.id, serviceDate: date, stage, quantities: q, idempotencyKey: `seed-${stage}-${slot.id}-${date}` });
    if (stage === 'delivered') {
      for (const id of Object.keys(q)) {
        const short = at0(finalized, id) - at0(q, id);
        if (short > 0) {
          server.recordDiscrepancy(SYSTEM_KITCHEN, {
            slotId: slot.id, serviceDate: date, itemId: id, kind: 'Shortage', quantity: short,
            note: 'Short packed at dispatch, counted at the site', idempotencyKey: `seed-disc-${slot.id}-${date}-${id}`,
          });
        }
      }
    }
  }
}

function octoberLines(slots: ServiceSlot[], server: MockServer, rand: () => number): InvoiceLine[] {
  const lines: InvoiceLine[] = [];
  for (const date of datesBetween('2026-10-01', '2026-10-31')) {
    for (const slot of slots) {
      const ctx = server.ctx(slot.id);
      if (!ctx.service.operatingDays.includes(dayOfWeek(date))) continue;
      const eligible = server.state.employees.filter((e) => e.locationId === slot.locationId && e.eligibility.some((x) => x.mealPeriods.includes(slot.mealPeriod))).length;
      const quantity = Math.round(eligible * (0.68 + rand() * 0.2));
      const avg = menuFor(slot.id).reduce((a, m) => a + m.price, 0) / menuFor(slot.id).length;
      const unit = Math.round(avg / 100) * 100;
      const share = server.shareFor(ctx.agreement.id, unit, date);
      lines.push({
        serviceDate: date, locationName: ctx.location.name, mealPeriod: slot.mealPeriod, quantity,
        gross: unit * quantity, companyShare: share.company * quantity, employeeShare: share.employee * quantity,
      });
    }
  }
  return lines;
}

export function createSeed(): DbState {
  const rand = rng(20261129);
  const state = baseState();
  makeEmployees(state, rand);
  state.users = [
    { id: 'u-mahmuda', name: 'Mahmuda Khanam', phone: '01711000001', role: 'cateringAdmin', status: 'Active', invitedAt: dhakaInstant('2026-06-15', '10:00') },
    { id: 'u-shirin', name: 'Shirin Akter', phone: '01711000002', role: 'operator', status: 'Active', invitedAt: dhakaInstant('2026-06-15', '10:05') },
    { id: 'u-rafiq', name: 'Rafiqul Islam', phone: '01711000006', role: 'operator', status: 'Active', invitedAt: dhakaInstant('2026-08-02', '11:20') },
    { id: 'u-jamal', name: 'Jamal Uddin', phone: '01711000003', role: 'kitchen', status: 'Active', invitedAt: dhakaInstant('2026-06-16', '09:00') },
    { id: 'u-kamrul', name: 'Kamrul Islam', phone: '01711000004', role: 'finance', status: 'Active', invitedAt: dhakaInstant('2026-06-16', '09:10') },
    { id: 'u-tanvir', name: 'Tanvir Hossain', phone: '01711000101', role: 'corporateAdmin', accountId: S.nodi, locationIds: [S.banani, S.gulshan], status: 'Active', invitedAt: dhakaInstant('2026-06-28', '15:00') },
    { id: 'u-padma-admin', name: 'Nargis Parvin', phone: '01811000201', role: 'corporateAdmin', accountId: S.padma, locationIds: [S.tejgaon], status: 'Active', invitedAt: dhakaInstant('2026-02-20', '12:00') },
    { id: 'u-sumon', name: 'Sumon Ahmed', phone: '01911000007', role: 'kitchen', status: 'Invited', invitedAt: dhakaInstant('2026-11-27', '16:40') },
  ];
  const server = new MockServer(state);

  // Menus published by the catering team up to a week ahead (CMD-022, CMD-023).
  server.setNow(dhakaInstant('2026-11-12', '15:00'));
  for (const slot of state.slots) {
    const dates = datesBetween(DEMO.historyFrom, DEMO.publishedTo);
    server.publishMenu(SYSTEM_OPERATOR, { slotId: slot.id, dates, items: menuFor(slot.id), idempotencyKey: `seed-pub-${slot.id}`, allowPast: true });
  }

  // History: selections, finalization and fulfilment for each service day before the demo.
  for (const date of datesBetween(DEMO.historyFrom, addDays(DEMO.date, -1))) {
    for (const slot of state.slots) {
      const ctx = server.ctx(slot.id);
      if (!server.isServiceDay(ctx.service, date)) continue;
      simulateSelections(server, slot, date, 0.72 + rand() * 0.18, rand);
      completeHistory(server, slot, date, rand, { deliver: true });
    }
  }

  // Demo day. Tejgaon breakfast is already delivered; Tejgaon lunch is locked, waiting to be
  // finalized; Nodi lunches and snacks are open.
  const t = (id: string) => must(state.slots.find((s) => s.id === id));
  simulateSelections(server, t(S.slotTejgaonBreakfast), DEMO.date, 0.86, rand, 0.02);
  completeHistory(server, t(S.slotTejgaonBreakfast), DEMO.date, rand, { deliver: true });
  simulateSelections(server, t(S.slotTejgaonLunch), DEMO.date, 0.7, rand);
  simulateSelections(server, t(S.slotBananiLunch), DEMO.date, 0.5, rand);
  simulateSelections(server, t(S.slotGulshanLunch), DEMO.date, 0.55, rand);
  simulateSelections(server, t(S.slotBananiSnacks), DEMO.date, 0.3, rand);
  // Push biryani close to its capacity so the near-capacity state shows.
  server.setNow(DEMO.start - 20 * 60_000);
  for (const e of state.employees.filter((x) => x.locationId === S.banani)) {
    const sum = server.periodSummary(SYSTEM_OPERATOR, S.slotBananiLunch, DEMO.date);
    if (!sum.ok) break;
    const b = must(sum.value.items.find((i) => i.item.id === S.itemBiryani));
    if ((b.remaining ?? 0) <= 3) break;
    if (e.id === S.empFarhana) continue;
    if (state.selections.some((s) => s.employeeId === e.id && s.slotId === S.slotBananiLunch && s.serviceDate === DEMO.date && !s.cancelledAt)) continue;
    server.selectMeal({ userId: `u-${e.id}`, name: e.name, role: 'employee', accountId: S.nodi, employeeId: e.id }, {
      employeeId: e.id, slotId: S.slotBananiLunch, serviceDate: DEMO.date, itemId: S.itemBiryani, idempotencyKey: `seed-near-${e.id}`,
    });
  }
  // Farhana has chosen tomorrow already, but not today.
  state.selections = state.selections.filter((s) => !(s.employeeId === S.empFarhana && s.serviceDate >= DEMO.date));
  server.setNow(DEMO.start - 26 * 60 * 60_000);
  const farhana: Actor = PERSONAS.employee;
  server.selectMeal(farhana, { employeeId: S.empFarhana, slotId: S.slotBananiLunch, serviceDate: '2026-11-30', itemId: S.itemFish, idempotencyKey: 'seed-f-30' });

  // October invoices: Nodi paid in full, Padma issued and unpaid.
  server.setNow(dhakaInstant('2026-11-03', '11:00'));
  const nodiSlots = state.slots.filter((s) => server.ctx(s.id).agreement.id === S.agreementNodi);
  const padmaSlots = state.slots.filter((s) => server.ctx(s.id).agreement.id === S.agreementPadma);
  const mk = (agreementId: string, accountId: string, number: string, lines: InvoiceLine[]) => {
    const inv = {
      id: `inv-${number.toLowerCase()}`, number, accountId, agreementId, periodFrom: '2026-10-01', periodTo: '2026-10-31',
      status: 'Issued' as const, lines, adjustments: [],
      totalGross: lines.reduce((a, l) => a + l.gross, 0), totalCompany: lines.reduce((a, l) => a + l.companyShare, 0),
      totalEmployee: lines.reduce((a, l) => a + l.employeeShare, 0),
      createdAt: dhakaInstant('2026-11-02', '16:00'), issuedAt: dhakaInstant('2026-11-03', '11:00'), issuedBy: 'Kamrul Islam',
    };
    state.invoices.push(inv);
    return inv;
  };
  const nodiOct = mk(S.agreementNodi, S.nodi, 'INV-2026-10-014', octoberLines(nodiSlots, server, rand));
  mk(S.agreementPadma, S.padma, 'INV-2026-10-009', octoberLines(padmaSlots, server, rand));
  state.payments.push({
    id: 'pay-1', invoiceId: nodiOct.id, amount: nodiOct.totalCompany, receivedOn: '2026-11-18',
    reference: 'BEFTN 2611180042', recordedBy: 'Kamrul Islam', at: dhakaInstant('2026-11-18', '14:10'),
  });

  // Keep the seeded audit trail to the demo window so the log stays readable.
  const auditFrom = dhakaInstant(addDays(DEMO.date, -2), '00:00');
  state.audit = state.audit.filter((a) => a.at >= auditFrom);
  state.notices = state.notices.filter((n) => n.at >= auditFrom);
  state.processedKeys = {};
  state.now = DEMO.start;
  return state;
}
