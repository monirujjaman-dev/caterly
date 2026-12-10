# ADR-0005: Web UI component foundation (Tailwind CSS, shadcn/ui, Radix, Lucide)

- **Status:** Proposed — needs product-owner acceptance (`owner-approved` on the PR)
- **Scope:** `web/`
- **Amends:** ADR-0001 (web tooling: Vite, ESLint, TypeScript strict). Settles the icon-library
  question left open in `docs/ux/design-system.md` and `DESIGN.md`.

## Context

The web prototype styled every component by hand: about 640 lines of BEM CSS plus custom
`<dialog>`, toast, field and icon code. That worked, but:

- accessible behaviour for dialogs, side sheets and the mobile navigation (focus trap, focus
  return, Escape, inert page, scroll lock) was our own code to maintain;
- each new screen added more one-off CSS, and spacing and states drifted;
- the icon library was still "not chosen yet, needs an ADR".

The product owner asked for a redesign on shadcn/ui with strong UI/UX. Every dependency must be
free and open source (ADR-0003).

## Decision

| Concern | Choice | Version | License |
|---|---|---|---|
| Styling | Tailwind CSS v4 through `@tailwindcss/vite` (build time only) | 4.3.5 | MIT |
| Components | shadcn/ui, copied into `web/src/components/ui/` and owned by us (the CLI is not a dependency) | CLI 4.24.1 | MIT |
| Accessible primitives | Radix UI (`radix-ui` unified package) | 1.8.4 | MIT |
| Variants and class merging | `class-variance-authority`, `clsx`, `tailwind-merge` | 0.7.1, 2.1.1, 3.7.3 | Apache 2.0, MIT, MIT |
| Enter/exit animation utilities | `tw-animate-css` (CSS only, build time) | 1.4.0 | MIT |
| Icons | Lucide (`lucide-react`), the set shadcn/ui uses | 1.89.0 | ISC |

Rules:

1. **Tokens stay the source of truth.** `web/src/styles/tokens.css` keeps the Kitchen Pass
   palette. It also defines the shadcn variable contract (`--primary`, `--accent`, `--ring`, …)
   as aliases of the Caterly semantic tokens. `globals.css` maps them into Tailwind's theme.
   No component uses a raw hex value.
2. **Product primitives wrap shadcn.** Screens import `Button`, `Badge`, `Field`, `Dialog`,
   `InlineAlert`, `EmptyState`, `Skeleton` and `Icon` from `web/src/ui/`. These carry the
   design rules (variant names, status pairs, 44 px targets, focus return). The shadcn files
   in `components/ui/` are tuned to DESIGN.md and edited like our own code.
3. **Native controls where they are better.** Selects are `NativeSelect` (a real `<select>`),
   and radios and checkboxes stay native. They work best on low-end phones and with screen
   readers, and the meal-choice tests drive them directly.
4. **Domain layouts stay in CSS.** The quantity ladder, meal calendar and master/detail live
   in `app.css` in the `components` layer, so Tailwind utilities can still override them.
5. Light theme only for the MVP (DESIGN.md). The token contract allows a dark theme later.

## Consequences

- Dialogs, sheets and the mobile drawer get Radix focus management. Radix returns focus only
  to a `DialogTrigger`, so our `Dialog` wrapper returns focus to the opening button itself.
- About 300 lines of hand-written CSS are gone. New screens are built from utilities and
  primitives, not new CSS.
- The production bundle grows by the Radix pieces in use. Lucide is tree-shaken per icon.
- The `@/` import alias is added (Vite and TypeScript) because shadcn/ui expects it.
- Rejected:
  - **MUI, Chakra, Mantine.** Their runtime styling and theming would replace our tokens rather
    than use them, and they are heavier.
  - **Headless UI.** Fewer primitives than Radix.
  - **Keep hand-written CSS.** It is what we had, and maintaining accessible overlays ourselves
    is the risk this ADR removes.
- Revisit if bundle size becomes a problem on low-end phones: code-split the role areas first.
