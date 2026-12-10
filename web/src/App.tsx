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
  const longest = all.filter((n) => current.startsWith(`${n.to}/`)).sort((a, b) => b.to.length - a.to.length)[0];
  return longest?.to === to;
}

/* ---------------- demo bar: clock, persona, reset ---------------- */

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
    <aside className="demo-bar" aria-label="Demo controls">
      <div className="demo-bar__inner">
        <p className="demo-bar__label">
          <span className="demo-bar__tag">Demo</span>
          <span className="hide-mobile">Fictional data · demo time</span>
          <time className="num t-strong">{formatCutoff(now)}</time>
        </p>
        <button type="button" className="demo-bar__toggle" aria-expanded={open} onClick={() => { setOpen(!open); }}>
          <Icon name="chevronDown" size={16} /> Controls
        </button>
        <div className="demo-bar__controls" data-open={open || undefined}>
          <Button size="sm" variant="quiet" icon="clock" onClick={() => { api.advance(15 * 60_000); }}>+15 min</Button>
          {nextCutoff && (
            <Button size="sm" variant="quiet" icon="forward" onClick={() => { api.setNow(nextCutoff); }}>Cutoff {formatTime(nextCutoff)}</Button>
          )}
          <Button size="sm" variant="quiet" icon="chevronRight" onClick={() => { api.setNow(dhakaInstant(addDays(dhakaDate(now), 1), '09:00')); }}>Next day</Button>
          <Button size="sm" variant="quiet" icon="alert" onClick={() => { api.failNextRequest(); }}>Fail next request</Button>
          <Button size="sm" variant="quiet" icon="reset" onClick={() => { api.reset(); navigate(personaKey ? PERSONAS[personaKey].home : '/'); }}>Reset</Button>
          <label className="demo-bar__persona">
            <span className="visually-hidden">Viewing as</span>
            <select
              className="input input--sm"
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
            </select>
          </label>
        </div>
      </div>
    </aside>
  );
}

/* ---------------- role chooser (demo sign-in) ---------------- */

function RoleChooser() {
  const { signIn } = useSession();
  const order: PersonaKey[] = ['employee', 'corporateAdmin', 'cateringAdmin', 'operator', 'kitchen', 'finance'];
  return (
    <main className="chooser" id="main">
      <div className="chooser__brand">
        <img src="/brand/caterly-logo.svg" alt="Caterly" width={148} height={40} />
      </div>
      <h1 className="page-title">Choose a role to explore</h1>
      <p className="chooser__lead">
        One service day at Ranna Ghor Catering, end to end: employees choose before cutoff, the corporate admin fills the gaps,
        the catering team finalizes, the kitchen cooks and delivers, finance bills. Every number comes from the same demo data.
      </p>
      <ol className="chooser__list" role="list">
        {order.map((k) => {
          const p = PERSONAS[k];
          return (
            <li key={k}>
              <button type="button" className="chooser__role" onClick={() => { signIn(k); navigate(p.home); }}>
                <span className="chooser__title">{p.title}</span>
                <span className="chooser__name">{p.name}</span>
                <span className="chooser__desc">{p.description}</span>
                <Icon name="chevronRight" className="chooser__chev" />
              </button>
            </li>
          );
        })}
      </ol>
      <p className="t-sub">All companies and people are fictional. Demo state is kept in this browser; use Reset demo in the bar above to start again.</p>
    </main>
  );
}

/* ---------------- shell ---------------- */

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

  const navList = (
    <ul className="nav__list" role="list">
      {nav.map((n) => (
        <li key={n.to}>
          <Link to={n.to} className="nav__link" aria-current={isActive(path, n.to, nav) ? 'page' : undefined}>
            <Icon name={n.icon} />
            <span>{n.label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="shell" data-role={actor.role}>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="topbar">
        <button type="button" className="icon-btn topbar__menu" aria-label="Open navigation" aria-expanded={menuOpen} onClick={() => { setMenuOpen(true); }}>
          <Icon name="menu" />
        </button>
        <img className="topbar__mark" src="/brand/caterly-mark.svg" alt="" width={28} height={28} />
        <span className="topbar__title">{title}</span>
        <span className="topbar__user">{actor.name}</span>
      </header>
      <nav className="rail" aria-label="Main">
        <div className="rail__brand">
          <img src="/brand/caterly-logo.svg" alt="Caterly" width={124} height={34} />
          <span className="rail__tenant">{title}</span>
        </div>
        {navList}
        <div className="rail__user">
          <span className="t-strong">{actor.name}</span>
          <span className="t-sub">{actor.title}</span>
          <Button size="sm" variant="tertiary" onClick={() => { signOut(); navigate('/'); }}>Switch role</Button>
        </div>
      </nav>
      {menuOpen && (
        <div className="drawer" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="drawer__scrim" onClick={() => { setMenuOpen(false); }} />
          <nav className="drawer__panel" aria-label="Main">
            <div className="drawer__head">
              <img src="/brand/caterly-logo.svg" alt="Caterly" width={112} height={30} />
              <button type="button" className="icon-btn" aria-label="Close navigation" onClick={() => { setMenuOpen(false); }} autoFocus><Icon name="close" /></button>
            </div>
            {navList}
            <div className="rail__user">
              <span className="t-strong">{actor.name}</span>
              <span className="t-sub">{actor.title}</span>
              <Button size="sm" variant="tertiary" onClick={() => { signOut(); navigate('/'); }}>Switch role</Button>
            </div>
          </nav>
        </div>
      )}
      <main className="main" id="main" tabIndex={-1}>
        {allowed ? route.render() : route ? (
          <div className="page"><EmptyState icon="lock" title="You don't have access to this page" action={<Button onClick={() => { navigate(actor.home); }}>Go to your home page</Button>}>Your role, {actor.title.toLowerCase()}, cannot open it.</EmptyState></div>
        ) : (
          <div className="page"><EmptyState icon="info" title="Page not found" action={<Button onClick={() => { navigate(actor.home); }}>Go to your home page</Button>} /></div>
        )}
      </main>
      {actor.role === 'employee' && (
        <nav className="tabbar" aria-label="Employee">
          {nav.map((n) => (
            <Link key={n.to} to={n.to} className="tabbar__link" aria-current={isActive(path, n.to, nav) ? 'page' : undefined}>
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
