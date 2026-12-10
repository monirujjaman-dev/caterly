---
version: 1
slug: "web-src-app-tsx"
primary_target: "web/src/App.tsx"
related_targets: []
---

# Surface brief: corporate meal web app (web/)

Scope: the authenticated corporate meal app — catering operator service day (hub), menu
publication, corporate admin (employees, eligibility, selections on behalf, no-selection list),
employee meal calendar (mobile first), kitchen/dispatch quantities, finance (shares, invoices,
payments). Mode: Operate. Data: in-browser mock API enforcing CMD rules, seeded demo data
labelled as demo. Regular customer ordering excluded (draft).

## Direction contract

THESIS: A service day is a ladder of distinct quantities moving toward a fixed cutoff. The
screen refuses the category default of KPI tiles over a generic orders table; it leads with the
meal period that closes next and the numbers the kitchen will trust.

OWN-WORLD: Kitchen Pass tokens unchanged: plate white surfaces on counter mist, divider-gray
rules, ink text, Pass Green for the one action and confirmation, saffron only as the "needs a
human eye" dot and the brand knob. Tabular numerals everywhere. Status = text + icon badges.

STORY: The operator sees which meal period closes next and how full it is, finalizes it at
cutoff, records planned/prepared/dispatched/delivered, and finance bills from finalized
quantities with company and employee shares kept apart. Employees pick a meal before an
absolute cutoff; admins fill gaps for their own locations.

FIRST VIEWPORT: Desktop: left nav rail; a service list column ordered by cutoff (meal period,
location, account, cutoff, selected/capacity, worded state); the detail pane with title, absolute
cutoff and remaining time, the seven-step quantity ladder full width, then directly beneath it the
action well holding the single next action (Finalize lunch, Record adjustment), then the
items/selected/not-selected tabs. Mobile: list first, detail as its own view, action well under the
ladder inside the first viewport.

FORM: Service list + ladder, position 4 of my ordered list (master-detail with quantity
ladder). seed:e6246d23cc5559c5

Signature move: the quantity ladder: seven labelled steps on one continuous track; a step's
segment turns green when the server records that quantity, the next step is striped, the
Finalized step is stamped with its snapshot version, and a discrepancy step carries a worded
warning. Motion grammar: 150–200 ms state transitions only; the ladder segment fill and the
changed number fading in; nothing on page load; reduced motion removes all of it.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
