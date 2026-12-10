import { useEffect, useState, type ReactNode } from 'react';
import type { Role } from './api/types';
import { api } from './api/client';
import { useNow, useQuery } from './api/hooks';
import { navigate, useRoute } from './app/router';
import { Link } from './ui/Link';
import { useSession, type PersonaKey } from './app/session';
import { SessionProvider } from './app/SessionProvider';
import { PERSONAS } from './mock/seed';
import { dhakaInstant, addDays, dhakaDate } from './lib/time';
import { formatCutoff, formatTime } from './lib/format';
import { Icon, type IconName } from './ui/Icon';
import { Button, EmptyState, ToastProvider } from './ui/primitives';
import { cn } from '@/lib/cn';
import { Button as UiButton } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { ServiceDay } from './features/operator/ServiceDay';
import { Menus } from './features/operator/Menus';
import { Agreements } from './features/operator/Agreements';
import { Production } from './features/kitchen/Production';
import { AdminToday } from './features/admin/AdminToday';
import { Employees } from './features/admin/Employees';
import { MealCalendar } from './features/employee/MealCalendar';
import { History } from './features/employee/History';
import { Contributions, InvoiceDetail, Invoices } from './features/finance/Billing';
import { AuditLog } from './features/audit/AuditLog';
import { AccountDetail, Accounts } from './features/setup/Accounts';
import { AgreementDetail, ServiceSetup } from './features/setup/Agreement';
import { Users } from './features/setup/Users';

interface RouteDef { path: string; roles: Role[]; render: () => ReactNode }

const ROUTES: RouteDef[] = [
  { path: '/ops', roles: ['operator'], render: () => <ServiceDay /> },
  { path: '/ops/menus', roles: ['operator'], render: () => <Menus /> },
  { path: '/ops/agreements', roles: ['operator'], render: () => <Agreements /> },
  { path: '/kitchen', roles: ['kitchen', 'operator'], render: () => <Production /> },
  { path: '/admin', roles: ['corporateAdmin'], render: () => <AdminToday /> },
  { path: '/admin/employees', roles: ['corporateAdmin'], render: () => <Employees /> },
  { path: '/admin/invoices', roles: ['corporateAdmin'], render: () => <Invoices base="/admin/invoices" /> },
  { path: '/admin/invoices/invoice', roles: ['corporateAdmin'], render: () => <InvoiceDetail base="/admin/invoices" /> },
  { path: '/me', roles: ['employee'], render: () => <MealCalendar /> },
  { path: '/me/history', roles: ['employee'], render: () => <History /> },
  { path: '/finance', roles: ['finance'], render: () => <Invoices /> },
  { path: '/finance/invoice', roles: ['finance'], render: () => <InvoiceDetail /> },
  { path: '/finance/contributions', roles: ['finance'], render: () => <Contributions /> },
  { path: '/setup', roles: ['cateringAdmin'], render: () => <Accounts /> },
  { path: '/setup/account', roles: ['cateringAdmin'], render: () => <AccountDetail /> },
  { path: '/setup/agreement', roles: ['cateringAdmin'], render: () => <AgreementDetail /> },
  { path: '/setup/service', roles: ['cateringAdmin'], render: () => <ServiceSetup /> },
  { path: '/setup/users', roles: ['cateringAdmin'], render: () => <Users /> },
  { path: '/audit', roles: ['cateringAdmin', 'operator', 'finance', 'corporateAdmin'], render: () => <AuditLog /> },
];

const NAV: Record<Role, { to: string; label: string; icon: IconName }[]> = {
  cateringAdmin: [
    { to: '/setup', label: 'Corporate accounts', icon: 'building' },
    { to: '/setup/users', label: 'Users and roles', icon: 'users' },
    { to: '/audit', label: 'Audit log', icon: 'history' },
  ],
  operator: [
    { to: '/ops', label: 'Service day', icon: 'calendar' },
    { to: '/ops/menus', label: 'Menus', icon: 'book' },
    { to: '/kitchen', label: 'Kitchen and dispatch', icon: 'pot' },
    { to: '/ops/agreements', label: 'Agreements', icon: 'building' },
    { to: '/audit', label: 'Audit log', icon: 'history' },
  ],
  kitchen: [{ to: '/kitchen', label: 'Kitchen and dispatch', icon: 'pot' }],
  finance: [
    { to: '/finance', label: 'Invoices', icon: 'receipt' },
    { to: '/finance/contributions', label: 'Employee contributions', icon: 'wallet' },
    { to: '/audit', label: 'Audit log', icon: 'history' },
  ],
  corporateAdmin: [
    { to: '/admin', label: 'Meal selections', icon: 'calendar' },
    { to: '/admin/employees', label: 'Employees', icon: 'users' },
    { to: '/admin/invoices', label: 'Invoices', icon: 'receipt' },
    { to: '/audit', label: 'Audit log', icon: 'history' },
  ],
  employee: [
    { to: '/me', label: 'Meals', icon: 'plate' },
    { to: '/me/history', label: 'History', icon: 'history' },
  ],
};

function isActive(current: string, to: string, all: { to: string }[]) {
  if (current === to) return true;
  // A page with its own nav item is that item, not its parent section.
  if (all.some((n) => n.to === current)) return false;
  const longest = all.filter((n) => current.startsWith(`${n.to}/`)).sort((a, b) => b.to.length - a.to.length)[0];
  return longest?.to === to;
}

/* ---------------- demo bar: clock, persona, reset (not product UI) ---------------- */

function DemoBar() {
  const { personaKey, signIn, signOut } = useSession();
  const now = useNow();
  const [open, setOpen] = useState(false);
  const nextCutoff = (() => {
    const s = api.server;
    const today = dhakaDate(now);
    const candidates = [today, addDays(today, 1)].flatMap((d) => s.state.slots.map((slot) => ({ slot, d, at: s.cutoffAt(slot, d) })))
      .filter((c) => c.at > now && s.isServiceDay(s.ctx(c.slot.id).service, c.d))
      .sort((a, b) => a.at - b.at);
    return candidates[0]?.at;
  })();
  return (
    <aside className="relative z-30 border-b bg-neutral-tint text-sm text-neutral" aria-label="Demo controls">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-1">
        <p className="flex min-h-9 items-center gap-2">
          <span className="rounded-sm bg-saffron-wash px-2 py-0.5 text-xs font-semibold text-saffron-text">Demo</span>
          <span className="hidden md:inline">Fictional data · demo time</span>
          <time className="font-semibold tabular-nums text-foreground">{formatCutoff(now)}</time>
        </p>
        <button
          type="button"
          className="ml-auto inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-md px-2 font-medium hover:bg-muted lg:hidden"
          aria-expanded={open}
          onClick={() => { setOpen(!open); }}
        >
          <Icon name="chevronDown" size={16} className={cn('transition-transform duration-200', open && 'rotate-180')} /> Controls
        </button>
        <div className={cn('w-full flex-wrap items-center gap-x-2 gap-y-1 pb-2 lg:ml-auto lg:flex lg:w-auto lg:pb-0', open ? 'flex' : 'hidden')}>
          <Button size="sm" variant="quiet" icon="clock" onClick={() => { api.advance(15 * 60_000); }}>+15 min</Button>
          {nextCutoff && (
            <Button size="sm" variant="quiet" icon="forward" onClick={() => { api.setNow(nextCutoff); }}>Cutoff {formatTime(nextCutoff)}</Button>
          )}
          <Button size="sm" variant="quiet" icon="chevronRight" onClick={() => { api.setNow(dhakaInstant(addDays(dhakaDate(now), 1), '09:00')); }}>Next day</Button>
          <Button size="sm" variant="quiet" icon="alert" onClick={() => { api.failNextRequest(); }}>Fail next request</Button>
          <Button size="sm" variant="quiet" icon="reset" onClick={() => { api.reset(); navigate(personaKey ? PERSONAS[personaKey].home : '/'); }}>Reset</Button>
          <label className="inline-flex items-center gap-2">
            <span className="sr-only">Viewing as</span>
            <NativeSelect
              size="sm"
              value={personaKey ?? ''}
              onChange={(e) => {
                const k = e.target.value as PersonaKey | '';
                if (!k) { signOut(); navigate('/'); return; }
                signIn(k);
                navigate(PERSONAS[k].home);
              }}
            >
              <option value="">Choose a role</option>
              {Object.entries(PERSONAS).map(([k, p]) => <option key={k} value={k}>{p.title}: {p.name}</option>)}
            </NativeSelect>
          </label>
        </div>
      </div>
    </aside>
  );
}

/* ---------------- role chooser (demo sign-in) ---------------- */

const PERSONA_ICON: Record<PersonaKey, IconName> = {
  employee: 'plate',
  corporateAdmin: 'building',
  cateringAdmin: 'clipboard',
  operator: 'calendar',
  kitchen: 'pot',
  finance: 'receipt',
};

function RoleChooser() {
  const { signIn } = useSession();
  const order: PersonaKey[] = ['employee', 'corporateAdmin', 'cateringAdmin', 'operator', 'kitchen', 'finance'];
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 pt-10 pb-12 md:pt-16" id="main">
      <div className="flex flex-col gap-4">
        <img src="/brand/caterly-logo.svg" alt="Caterly" width={148} height={40} />
        <h1 className="page-title">Choose a role to explore</h1>
        <p className="max-w-[62ch] text-lg text-muted-foreground">
          One service day at Ranna Ghor Catering, end to end: employees choose before cutoff, the corporate admin fills the gaps,
          the catering team finalizes, the kitchen cooks and delivers, finance bills. Every number comes from the same demo data.
        </p>
      </div>
      <ol className="grid list-none gap-3 p-0 md:grid-cols-2 lg:grid-cols-3" role="list">
        {order.map((k) => {
          const p = PERSONAS[k];
          return (
            <li key={k} className="flex">
              <button
                type="button"
                className="group grid w-full cursor-pointer grid-cols-[auto_1fr_auto] items-start gap-x-4 gap-y-1 rounded-lg border bg-card p-5 text-left shadow-sm transition-colors duration-150 hover:border-primary hover:bg-accent focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
                onClick={() => { signIn(k); navigate(p.home); }}
              >
                <span className="row-span-3 grid size-11 place-items-center rounded-md bg-secondary text-primary" aria-hidden="true">
                  <Icon name={PERSONA_ICON[k]} size={22} />
                </span>
                <span className="text-lg font-semibold">{p.title}</span>
                <Icon name="chevronRight" className="row-span-3 self-center text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-primary" />
                <span className="font-medium text-primary">{p.name}</span>
                <span className="text-sm text-muted-foreground">{p.description}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="text-sm text-muted-foreground">All companies and people are fictional. Demo state is kept in this browser; use Reset in the demo bar above to start again.</p>
    </main>
  );
}

/* ---------------- shell ---------------- */

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
}

function UserCard({ name, title, onSwitch }: { name: string; title: string; onSwitch: () => void }) {
  return (
    <div className="mt-auto flex flex-col gap-3 border-t pt-4">
      <div className="flex items-center gap-3 px-3">
        <span className="grid size-9 flex-none place-items-center rounded-full bg-secondary text-sm font-semibold text-primary" aria-hidden="true">{initials(name)}</span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold">{name}</span>
          <span className="truncate text-sm text-muted-foreground">{title}</span>
        </span>
      </div>
      <Button size="sm" variant="quiet" icon="logOut" onClick={onSwitch}>Switch role</Button>
    </div>
  );
}

function Shell() {
  const { actor, signOut } = useSession();
  const { path } = useRoute();
  // The drawer belongs to the page it was opened on; navigating closes it.
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const menuOpen = menuFor === path;
  const setMenuOpen = (open: boolean) => { setMenuFor(open ? path : null); };
  const tenant = useQuery((s) => ({ ok: true as const, value: s.state.tenant.name }), []);
  useEffect(() => {
    if (actor && (path === '/' || path === '')) navigate(actor.home, undefined, { replace: true });
  }, [actor, path]);

  if (!actor) return <RoleChooser />;
  const nav = NAV[actor.role];
  const route = ROUTES.find((r) => r.path === path);
  const allowed = route && route.roles.includes(actor.role);
  const title = actor.role === 'corporateAdmin' || actor.role === 'employee' ? 'Nodi Software Ltd' : tenant.status === 'success' ? tenant.data : '';
  const switchRole = () => { signOut(); navigate('/'); };

  const navList = (
    <ul className="m-0 flex list-none flex-col gap-1 p-0" role="list">
      {nav.map((n) => (
        <li key={n.to}>
          <Link
            to={n.to}
            className="group flex min-h-11 items-center gap-3 rounded-md px-3 font-medium text-foreground no-underline transition-colors duration-150 hover:bg-muted aria-[current=page]:bg-secondary aria-[current=page]:text-primary"
            aria-current={isActive(path, n.to, nav) ? 'page' : undefined}
          >
            <Icon name={n.icon} className="text-muted-foreground group-aria-[current=page]:text-primary" />
            <span>{n.label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="shell min-h-[calc(100dvh-2.75rem)] lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]" data-role={actor.role}>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-card/95 px-1 backdrop-blur lg:hidden">
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger asChild>
            <UiButton variant="ghost" size="icon" aria-label="Open navigation">
              <Icon name="menu" />
            </UiButton>
          </SheetTrigger>
          <SheetContent side="left" aria-describedby={undefined} className="w-[min(20rem,86vw)] gap-6 bg-sidebar px-3 py-4">
            <SheetTitle className="flex h-11 items-center px-3">
              <img src="/brand/caterly-logo.svg" alt="Caterly" width={112} height={30} />
            </SheetTitle>
            <nav aria-label="Main" className="flex flex-1 flex-col gap-4">
              <span className="px-3 text-sm text-muted-foreground">{title}</span>
              {navList}
              <UserCard name={actor.name} title={actor.title} onSwitch={switchRole} />
            </nav>
          </SheetContent>
        </Sheet>
        <img src="/brand/caterly-mark.svg" alt="" width={28} height={28} />
        <span className="truncate font-semibold">{title}</span>
        <span className="ml-auto grid size-9 flex-none place-items-center rounded-full bg-secondary text-sm font-semibold text-primary" title={actor.name}>
          <span aria-hidden="true">{initials(actor.name)}</span>
          <span className="sr-only">{actor.name}</span>
        </span>
        <span className="w-1" />
      </header>
      <nav className="sticky top-0 hidden h-dvh flex-col gap-6 overflow-y-auto border-r bg-sidebar px-3 py-6 lg:flex" aria-label="Main">
        <div className="flex flex-col gap-2 px-3">
          <img src="/brand/caterly-logo.svg" alt="Caterly" width={124} height={34} />
          <span className="text-sm text-muted-foreground">{title}</span>
        </div>
        {navList}
        <UserCard name={actor.name} title={actor.title} onSwitch={switchRole} />
      </nav>
      <main className="main outline-none" id="main" tabIndex={-1}>
        {allowed ? route.render() : route ? (
          <div className="page"><EmptyState icon="lock" title="You don't have access to this page" action={<Button variant="primary" onClick={() => { navigate(actor.home); }}>Go to your home page</Button>}>Your role, {actor.title.toLowerCase()}, cannot open it.</EmptyState></div>
        ) : (
          <div className="page"><EmptyState icon="info" title="Page not found" action={<Button variant="primary" onClick={() => { navigate(actor.home); }}>Go to your home page</Button>} /></div>
        )}
      </main>
      {actor.role === 'employee' && (
        <nav className="fixed inset-x-0 bottom-0 z-20 grid auto-cols-fr grid-flow-col border-t bg-card pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Employee">
          {nav.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-sm font-medium text-muted-foreground no-underline aria-[current=page]:text-primary"
              aria-current={isActive(path, n.to, nav) ? 'page' : undefined}
            >
              <Icon name={n.icon} />
              <span>{n.label}</span>
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}

export function App({ initialPersona }: { initialPersona?: PersonaKey | null | undefined } = {}) {
  return (
    <SessionProvider initial={initialPersona}>
      <ToastProvider>
        <DemoBar />
        <Shell />
      </ToastProvider>
    </SessionProvider>
  );
}
