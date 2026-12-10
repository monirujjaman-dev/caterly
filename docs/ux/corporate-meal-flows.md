# UX spec: corporate meal flows (web)

Status: **Draft v0.1**, implemented as a working prototype in `web/` against an in-browser mock API.
Sources: CMD-001 … CMD-056 (finalized), `PRODUCT.md`, `DESIGN.md`, `docs/ux/design-system.md`.
Regular customer ordering is **out of scope** (Flows v1.0 and SRS v0.3 are draft).

## 1. The loop this spec covers

One service date, end to end:

1. The catering team publishes menus with price and optional capacity (CMD-022 … CMD-024).
2. Employees choose a meal before cutoff, on their phones (CMD-013, CMD-021, CMD-027 … CMD-031).
3. The corporate admin sees completion, selects on behalf of employees and fills gaps (CMD-012, CMD-027).
4. At cutoff, normal changes lock automatically (CMD-038). Post-cutoff overrides need a reason (CMD-032, CMD-033).
5. A catering operator finalizes. The no-selection policy runs and an immutable snapshot v1 is created
   (CMD-039, CMD-040). Later changes are adjustments (CMD-041, CMD-042).
6. The kitchen records planned, prepared, dispatched and delivered, plus discrepancies (CMD-046, CMD-047).
7. Finance invoices the company share on the agreement's billing basis, and records payments and disputes.
   Employee contributions are tracked separately (CMD-043 … CMD-050, §3.8).

### Demo assumption: finalization trigger (pending an ADR)

The product owner chose, for this prototype: **the period locks automatically at cutoff, and a catering
operator finalizes it.** The policy runs at finalization: *No meal* and *Default meal* apply at once, and
*Administrator assignment* uses the window between cutoff and finalization. An ADR must confirm this before
the backend implements it. Assigning a meal to an unselected employee during that window is the policy at
work, so it is not an override and needs no reason. Changing an existing selection after cutoff is an
override and needs one.

## 2. Roles, entry points and navigation

| Role | Home | Navigation | Density |
|---|---|---|---|
| Catering operator | `#/ops` Service day | Service day · Menus · Kitchen and dispatch · Agreements · Audit log | Desktop, master/detail |
| Kitchen and dispatch | `#/kitchen` | Kitchen and dispatch | Desktop or tablet |
| Finance | `#/finance` Invoices | Invoices · Employee contributions · Audit log | Desktop tables |
| Corporate admin | `#/admin` Meal selections | Meal selections · Employees · Invoices · Audit log | Desktop, works on tablet |
| Employee | `#/me` Your meals | Meals · History (bottom tab bar on phones) | Mobile first |
| Catering admin | `#/setup` Corporate accounts | Corporate accounts · Users and roles · Audit log | Desktop, works on tablet and phone |

Desktop has a left rail on Counter Mist. Mobile has a 56 px header with the mark and a navigation drawer, and
employees get a bottom tab bar. A route the role may not open shows "You don't have access to this page"; the
server also refuses (404 for out-of-scope records, CMD-014).

## 3. Screens

### 3.1 Service day (operator hub): *service list + quantity ladder*

- **List (left, 20 rem):** today's meal periods in cutoff order. Each row shows the period and location, the
  account, the absolute cutoff (with the day when it is not the service date), "48 of 63 selected" or
  "68 finalized", and a state badge. A saffron dot marks what needs a human: *Locked, not finalized*, or a
  delivery discrepancy.
- **Detail:** the title, the account, service and serving window; the cutoff block ("Cutoff 10:00 AM, Sun
  29 Nov" plus "40 min left", or the state); then the **quantity ladder**; then tabs: *Items*,
  *Selections (n)* and *Not selected (n)*; the no-selection policy line; and an action bar.
- **Action bar by state:** *Open*: a hint that finalization opens at cutoff, and no button. *Locked*: **Finalize lunch**
  (primary). *Finalized*: the snapshot line (version, time, actor), *Record adjustment*, *Open in kitchen*.
- **Finalize dialog** names the consequence: meals from selections, what happens to the employees with no
  selection under the policy, and a warning when the admin has not assigned everyone.
- **Adjustment dialog:** item, add or remove, quantity (with a "goes from X to Y" hint), and a required reason.
- **Mark unavailable** (before finalization): the dialog names the number of selections that will be
  cancelled and requires a reason, which affected employees see (CMD-025, CMD-055).
- Mobile: the list is the page; choosing a row opens the detail with a back link.

### 3.2 Quantity ladder (signature component)

Seven labelled steps: Selected, Finalized, Planned, Prepared, Dispatched, Delivered, Billed. These are separate
numbers (CMD-046). A 6 px track segment above each step is Pass Green when the server has recorded that
number, striped when it is the next step (up to Delivered), and neutral when it is not yet recorded. The
status line under the number uses words: "Recorded", "Next", "Not yet", "4 automatic, +3 adjusted" or "1 short".
Seven columns from 768 px, four on phones. A number that changes on screen fades in over 200 ms. Nothing
animates on load.

### 3.3 Menus (operator)

Pick a meal period, then two weeks of dates. Unpublished dates are checkboxes; published and closed dates
show their state ("Published · 4 items · open", "Victory Day"). Items have a price and an optional capacity
(empty means no limit). **Publish menu** publishes on the chosen dates; dates past cutoff are skipped
and reported back.

### 3.4 Kitchen and dispatch

The same master/detail. The list is ordered by serving time. The detail shows a compact ladder and a stage
table: Finalized, then Planned, Prepared, Dispatched and Delivered per item. The next stage's column is
editable and prefilled from the previous stage, and **Record planned/prepared/dispatched/delivered**
saves it. Stages must be recorded in order. After dispatch, *Record a discrepancy* (item, shortage or
rejected, quantity, what happened). A period that is not finalized shows "Not finalized yet", and any
live count is labelled as not a production quantity.

### 3.5 Corporate admin: meal selections

A completion row per meal period (meter plus "48 of 63 selected", cutoff, state), then the chosen
period's two lists: **No selection** (each with *Select meal*, or *Assign meal* in the
assignment window) and **Selected** (origin badge when it is not the employee's own, plus *Change*).
The on-behalf sheet shows each item with the employee and company shares from the server. After cutoff
it becomes an override with a required reason.

### 3.6 Corporate admin: employees

Search (name, ID, phone), location and status filters, and a paginated table. **Add employee** (side
sheet): employee ID, name, mobile (11 digits starting 01), location, department, eligible meal
periods. **Import**: paste CSV; nothing imports if any row fails, and the errors are listed by row.
The employee sheet holds details, **Eligibility** (meal periods with from and until dates),
**Employment status** (effective date and reason; inactive or suspended employees cannot select from
that date, CMD-019) and recent selections.

### 3.7 Employee: your meals (mobile first)

- Week strip (7 day chips: weekday, date, and the lunch state in words), or a month grid on desktop.
  Cells use the calendar states from the design system: *Choose*, *Selected*, *Selected by admin*,
  *Assigned automatically*, *Sold out*, *Locked*, *No service*, *Not in plan*, *Not published*.
- Day panel, one card per meal period: serving window, "Order by 10:00 AM, Sun 29 Nov (40 min left)",
  and radio options showing name, description, **You pay BDT 80.00 · Company pays BDT 120.00**, and "4 left"
  or *Sold out*.
- **Save selection** or **Change selection** sit in an action area that stays above the tab bar. The confirmation
  appears in place: "Saved. Rui fish curry with rice for lunch, Mon 30 Nov. You can change it until 10:00 AM, Mon
  30 Nov." (CMD-034). *Cancel selection* is available until cutoff.
- After cutoff the card shows the locked state and the selection; after finalization it shows what is served,
  its origin and the employee's share.
- Notices (menu change, admin selection, automatic assignment) show as a banner with *Mark as read*. These are in-app only;
  no SMS or email vendor is assumed.

### 3.8 Employee: history

Newest first: date and meal period, item, origin, then *Finalized*, *Active*, *Changed* or *Cancelled: item
unavailable*, plus the employee's share once finalized.

### 3.9 Finance

- **Invoices:** number and agreement, account, period, company amount, balance, then invoice status and
  payment status as **two badges** (plus *Disputed*).
- **Create invoice:** agreement and period. The draft is computed from the agreement's billing basis
  (finalized or delivered quantity). Meal periods still waiting for delivered quantities are left out and
  counted in the confirmation.
- **Invoice detail:** bill to, agreement, period, payment model and allowance, basis, issue record; totals
  for gross meal value, employee contributions (*not billed here*), company amount, paid and balance due;
  lines per service date, location and meal. No tax line, because VAT treatment is not decided. *Issue*
  (confirmation names the amount; issued invoices never change), *Record payment* (part payments
  allowed, never above the balance), *Record dispute* (amount, reason, owner, resolution history).
- **Employee contributions:** per employee and month: meals, contribution, settled, outstanding, and
  *Record settlement* with a reference. A banner states that the collection channel is not decided.

### 3.10 Audit log

Searchable and paginated: when, who (with role), what, record, and change (old struck through, then new),
with the reason when there is one. Corporate admins see only their account's entries.

### 3.11 Catering admin (tenant setup)

The catering admin configures what every other portal runs on. All changes are audited.

- **Corporate accounts** (CMD-005): a table of accounts with locations, agreements, active and draft
  services, active employees and corporate admins. **Add corporate account** opens the new account.
- **Account page:** service agreements, then locations (name and delivery address), contacts
  (name, role, mobile), departments, and the account's corporate admins.
- **Agreement page:** commercial terms with a **version history**. Each version shows its date range and
  *In force*, *Scheduled* or *Ended*. **Change terms** sets the payment model, allowance (fixed BDT or
  percentage), billing frequency and basis, a start date **after today**, and a required reason
  (CMD-009, §3.8 rule 5). Earlier dates keep their terms; finalized meals keep their shares and issued
  invoices are never recalculated. *Add service* creates a draft service: location, service days, and
  meal periods with cutoff (same day or day before) and serving window. New services start with the
  *No meal* policy (§3.7 default).
- **Service page:** for a draft, an **activation checklist** (location and meal periods, contacts,
  schedule and cutoff, payment model, meal policy, pricing). **Activate service** stays disabled until
  every item is done (CMD-008). Below it are the **service rules** (meal periods with today's cutoff, plus
  a rules version history) and **Change rules**: service days, cutoff per meal period, no-selection
  policy and default meal, from a future date with a reason. When active, **Close a date** (CMD-051, CMD-052)
  and **Suspend** (date range and reason, CMD-053) cancel existing selections on those dates and notify each
  employee with the reason (CMD-056). Finalized dates cannot be closed or suspended.
- **Users and roles:** name, mobile, role, scope and status (*Active*, *Invited*, *Deactivated*). Each person
  has their own mobile login, and a number cannot be reused (CMD-020). A corporate admin must be scoped to
  one account and at least one of its locations (CMD-014). Inviting someone shows a sign-in link to share,
  because no SMS or email vendor is chosen. A catering admin cannot change their own role or deactivate
  themselves. Role, scope and status changes are audited with old and new values.

Effective dating is modelled as versions: an agreement's or service's original fields are version 1,
and each change adds a dated version. Every rule lookup (share, cutoff, service days, policy, billing basis)
uses the version in force on the **service date**.

## 4. States every data view has

Loading uses skeleton lines, not spinners. Empty states explain the next action. Errors show the server's
message and **Try again**; `not_found` and `forbidden` get their own copy. While a command is in flight
its button shows a spinner and is disabled, and the idempotency key is reused until the command resolves.
The demo bar's *Fail next request* exercises the error state on any screen.

## 5. Accessibility and content

WCAG 2.2 AA tokens; 44 px targets (36 px small buttons only with a fine pointer); visible labels;
errors linked with `aria-describedby`; confirmations in `aria-live` regions; native `<dialog>` for
dialogs and sheets; a skip link; tabs with `role="tab"`. Status is always words plus an icon. Times are
absolute in Asia/Dhaka. Copy names actions and keeps their names in results ("Finalize lunch" leads to
"finalized").

## 6. Motion

State changes only, at 150–250 ms with `--ease-out`: ladder track fill and number fade-in, tab
underline, dialog and sheet entry, toast entry, and press feedback. Nothing runs on page load.
`prefers-reduced-motion` reduces all of it to short fades or none.

## 7. Open items for the product owner

1. **Finalization trigger:** confirm the demo assumption above in an ADR.
2. **Administrator assignment with gaps:** if the operator finalizes before the admin assigns everyone, the
   remaining employees get no meal. The prototype warns and allows it. Confirm this.
3. **Menu change replacement process (CMD-025):** the prototype cancels and notifies. Is automatic
   replacement needed?
4. **Employee contribution collection channel** (§3.8): still open. The prototype only records settlements.
5. **VAT/tax on invoices:** not decided. No tax line is shown.
6. **Router:** the prototype uses a hash router to avoid an unapproved dependency. It needs an ADR
   before production. Icons and components are Lucide and shadcn/ui (ADR-0005, proposed).
7. **Bangla:** strings are inline per feature and not yet extracted to a strings module (OQ-013).
8. **Who may activate a service and change terms:** the prototype gives this to the catering admin only.
   Confirm whether a catering operator may also do it, and whether changes need a second approver.
9. **Ending or replacing an agreement:** not modelled. Only prospective term changes are. Confirm the
   process for agreement end dates and renewals.
10. **Cutoff and policy changes on already published dates:** a change applies only from its effective
    date, which must be after today. Confirm whether a change may also take effect the same day for
    dates not yet open.
