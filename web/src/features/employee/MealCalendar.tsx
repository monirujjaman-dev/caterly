import { useState } from 'react';
import type { Actor } from '../../api/types';
import type { CalendarDay, CalendarPeriod } from '../../mock/server';
import { newIdempotencyKey } from '../../api/client';
import { useCommand, useNow, useQuery } from '../../api/hooks';
import { setQuery, useRoute } from '../../app/router';
import { useActor } from '../../app/session';
import { addDays, dhakaDate, startOfWeek } from '../../lib/time';
import { formatCutoff, formatDate, formatLongDate, formatMoney, formatMonth, formatRemaining, formatWindow, MEAL_PERIOD_LABEL } from '../../lib/format';
import { Icon, type IconName } from '../../ui/Icon';
import { Badge, Button, EmptyState, ErrorState, InlineAlert, PageHeader, Skeleton, type Tone } from '../../ui/primitives';
import { OriginBadge } from '../../ui/status';
import { fire, must } from '../../lib/util';

/** The calendar state of one meal period for the signed-in employee, in words (design-system calendar states). */
function periodCondition(p: CalendarPeriod): { label: string; tone: Tone; icon: IconName } {
  if (p.state === 'NoService') return { label: 'No service', tone: 'neutral', icon: 'calendarX' };
  if (!p.eligible) return { label: 'Not included in your plan', tone: 'neutral', icon: 'info' };
  if (p.state === 'NotPublished') return { label: 'Menu not published yet', tone: 'neutral', icon: 'info' };
  if (p.state === 'Finalized') {
    if (!p.finalizedLine) return { label: 'Finalized: no meal', tone: 'neutral', icon: 'lock' };
    if (p.finalizedLine.origin === 'Automatic') return { label: 'Assigned automatically', tone: 'info', icon: 'sparkle' };
    return { label: `Finalized: ${p.finalizedLine.itemName}`, tone: 'success', icon: 'checkCircle' };
  }
  if (p.state === 'Locked') return { label: p.selection ? `Locked: ${p.selection.itemName}` : 'Locked, cutoff passed', tone: 'neutral', icon: 'lock' };
  if (p.selection?.origin === 'Administrator') return { label: 'Selected by admin', tone: 'info', icon: 'userCheck' };
  if (p.selection) return { label: `Selected: ${p.selection.itemName}`, tone: 'success', icon: 'check' };
  if (p.options.length > 0 && p.options.every((o) => o.soldOut || o.unavailable)) return { label: 'Sold out', tone: 'warning', icon: 'slash' };
  return { label: 'Available', tone: 'neutral', icon: 'plate' };
}

function shortCondition(p: CalendarPeriod) {
  const c = periodCondition(p);
  if (p.state === 'Open' && p.eligible && !p.selection && c.label === 'Available') return { ...c, label: 'Choose' };
  if (c.label.startsWith('Selected: ') || c.label.startsWith('Finalized: ') || c.label.startsWith('Locked: ')) return { ...c, label: c.label.split(':')[0] };
  if (c.label === 'Not included in your plan') return { ...c, label: 'Not in plan' };
  if (c.label === 'Menu not published yet') return { ...c, label: 'Not published' };
  if (c.label === 'Locked, cutoff passed') return { ...c, label: 'Locked' };
  return c;
}

export function MealCalendar() {
  const actor = useActor();
  const now = useNow();
  const today = dhakaDate(now);
  const { query } = useRoute();
  const day = query.get('day') ?? today;
  const view = query.get('view') === 'month' ? 'month' : 'week';
  const from = view === 'month' ? startOfWeek(`${day.slice(0, 7)}-01`) : startOfWeek(day);
  const to = view === 'month' ? addDays(startOfWeek(addDays(`${day.slice(0, 7)}-01`, 34)), 6) : addDays(from, 6);
  const cal = useQuery((s) => s.employeeCalendar(actor, must(actor.employeeId), from, to), [actor.employeeId, from, to]);
  const notices = useQuery((s) => s.notices(actor), [actor.employeeId]);
  const unread = notices.status === 'success' ? notices.data.filter((n) => !n.read) : [];
  const dismiss = useCommand();

  const selectedDay = cal.status === 'success' ? cal.data.find((d) => d.date === day) : undefined;

  return (
    <div className="page page--narrow-mobile">
      <PageHeader
        title="Your meals"
        meta={<>Nodi Software Ltd · Banani HQ. Times are Asia/Dhaka.</>}
        actions={
          <div className="segmented-control hide-mobile" role="group" aria-label="Calendar view">
            <button type="button" aria-pressed={view === 'week'} onClick={() => { setQuery('view', undefined); }}>Week</button>
            <button type="button" aria-pressed={view === 'month'} onClick={() => { setQuery('view', 'month'); }}>Month</button>
          </div>
        }
      />
      {unread.length > 0 && (
        <InlineAlert
          tone="info"
          title={unread.length === 1 ? 'You have 1 new notice' : `You have ${String(unread.length)} new notices`}
          action={<Button size="sm" pending={dismiss.pending} onClick={fire(() => dismiss.run((s) => s.markNoticesRead(actor)))}>Mark as read</Button>}
        >
          <ul className="notice-list" role="list">{unread.slice(0, 3).map((n) => <li key={n.id}>{n.message}</li>)}</ul>
        </InlineAlert>
      )}

      <div className="calendar-layout">
        <section aria-label={view === 'month' ? formatMonth(day.slice(0, 7)) : 'Week'} className="calendar">
          <div className="calendar__nav">
            <Button size="sm" icon="chevronLeft" aria-label={view === 'month' ? 'Previous month' : 'Previous week'}
              onClick={() => { setQuery('day', view === 'month' ? `${addDays(`${day.slice(0, 7)}-01`, -1).slice(0, 7)}-01` : addDays(day, -7)); }}>
              <span className="visually-hidden">Previous</span>
            </Button>
            <h2 className="calendar__title">
              {view === 'month' ? formatMonth(day.slice(0, 7)) : `${formatDate(from)} to ${formatDate(to)}`}
            </h2>
            <Button size="sm" icon="chevronRight" aria-label={view === 'month' ? 'Next month' : 'Next week'}
              onClick={() => { setQuery('day', view === 'month' ? `${addDays(`${day.slice(0, 7)}-01`, 32).slice(0, 7)}-01` : addDays(day, 7)); }}>
              <span className="visually-hidden">Next</span>
            </Button>
            {day !== today && <Button size="sm" variant="tertiary" onClick={() => { setQuery('day', undefined); }}>Today</Button>}
          </div>
          {cal.status === 'loading' && <Skeleton lines={4} label="Loading your calendar" />}
          {cal.status === 'error' && <ErrorState message={cal.message} code={cal.code} onRetry={cal.retry} />}
          {cal.status === 'success' && (view === 'month'
            ? <MonthGrid days={cal.data} day={day} today={today} month={day.slice(0, 7)} />
            : <WeekStrip days={cal.data} day={day} today={today} />)}
        </section>

        <section className="day-panel" aria-labelledby="day-title">
          <h2 id="day-title" className="section-title">{formatLongDate(day)}</h2>
          {cal.status === 'loading' && <Skeleton lines={6} label="Loading meals" />}
          {cal.status === 'success' && !selectedDay && (
            <EmptyState icon="calendar" title="Pick a day">Choose a day on the calendar to see its meals.</EmptyState>
          )}
          {selectedDay && selectedDay.periods.length === 0 && <EmptyState icon="calendarX" title="No meals at your location" />}
          {selectedDay?.periods.map((p) => <PeriodCard key={`${p.slotId}-${day}`} period={p} date={day} actor={actor} now={now} />)}
        </section>
      </div>
    </div>
  );
}

function WeekStrip({ days, day, today }: { days: CalendarDay[]; day: string; today: string }) {
  return (
    <ul className="week-strip" role="list">
      {days.map((d) => {
        const main = d.periods.find((p) => p.mealPeriod === 'lunch') ?? d.periods[0];
        const c = main ? shortCondition(main) : { label: 'No service', tone: 'neutral' as Tone, icon: 'calendarX' as IconName };
        return (
          <li key={d.date}>
            <button type="button" className="day-chip" aria-current={d.date === day ? 'date' : undefined} data-today={d.date === today || undefined} data-tone={c.tone} onClick={() => { setQuery('day', d.date); }}>
              <span className="day-chip__dow">{formatDate(d.date).split(' ')[0]}</span>
              <span className="day-chip__num num">{Number(d.date.slice(8))}</span>
              <span className="day-chip__state"><Icon name={c.icon} size={14} />{c.label}</span>
              <span className="visually-hidden">{d.periods.map((p) => `${MEAL_PERIOD_LABEL[p.mealPeriod]}: ${periodCondition(p).label}`).join('. ')}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function MonthGrid({ days, day, today, month }: { days: CalendarDay[]; day: string; today: string; month: string }) {
  const weeks: CalendarDay[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  return (
    <table className="month-grid">
      <thead>
        <tr>{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <th key={d} scope="col">{d}</th>)}</tr>
      </thead>
      <tbody>
        {weeks.map((w) => (
          <tr key={w[0]?.date}>
            {w.map((d) => (
              <td key={d.date} data-outside={!d.date.startsWith(month) || undefined}>
                <button type="button" className="month-cell" aria-current={d.date === day ? 'date' : undefined} data-today={d.date === today || undefined} onClick={() => { setQuery('day', d.date); }}>
                  <span className="month-cell__num num">{Number(d.date.slice(8))}</span>
                  <MonthCellPeriods periods={d.periods} />
                </button>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One line when every meal period on the day has the same condition, else one line per period. */
function MonthCellPeriods({ periods }: { periods: CalendarPeriod[] }) {
  const conditions = periods.map((p) => ({ p, c: shortCondition(p) }));
  const first = conditions[0];
  if (first && conditions.every((x) => x.c.label === first.c.label)) {
    return (
      <span className={`month-cell__period tone-${first.c.tone}`}>
        <Icon name={first.c.icon} size={14} />
        <span>{first.c.label}{periods.length > 1 && <span className="visually-hidden"> for every meal</span>}</span>
      </span>
    );
  }
  return (
    <>
      {conditions.map(({ p, c }) => (
        <span key={p.slotId} className={`month-cell__period tone-${c.tone}`}>
          <Icon name={c.icon} size={14} />
          <span><span className="month-cell__meal">{MEAL_PERIOD_LABEL[p.mealPeriod]}</span> {c.label}</span>
        </span>
      ))}
    </>
  );
}

function ShareLine({ share }: { share: { gross: number; company: number; employee: number } }) {
  if (share.company === 0) return <span className="share">You pay <span className="num t-strong">{formatMoney(share.employee)}</span></span>;
  if (share.employee === 0) return <span className="share">Paid by your company</span>;
  return (
    <span className="share">
      You pay <span className="num t-strong">{formatMoney(share.employee)}</span>
      <span className="muted"> · Company pays <span className="num">{formatMoney(share.company)}</span></span>
    </span>
  );
}

function PeriodCard({ period: p, date, actor, now }: { period: CalendarPeriod; date: string; actor: Actor; now: number }) {
  const cmd = useCommand();
  const [choice, setChoice] = useState<string | undefined>(p.selection?.itemId);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [key, setKey] = useState(newIdempotencyKey);
  // When the server's selection changes (saved here or elsewhere), the choice follows it.
  const [seen, setSeen] = useState(p.selection?.itemId);
  if (seen !== p.selection?.itemId) {
    setSeen(p.selection?.itemId);
    setChoice(p.selection?.itemId);
  }
  const condition = periodCondition(p);
  const meal = MEAL_PERIOD_LABEL[p.mealPeriod];
  const editable = p.state === 'Open' && p.eligible;
  const dirty = choice !== undefined && choice !== p.selection?.itemId;
  const groupName = `opt-${p.slotId}-${date}`;

  const save = async () => {
    if (!choice) return;
    const r = await cmd.run((s) => s.selectMeal(actor, { employeeId: must(actor.employeeId), slotId: p.slotId, serviceDate: date, itemId: choice, idempotencyKey: key }));
    setKey(newIdempotencyKey());
    if (r.ok) {
      const name = p.options.find((o) => o.item.id === choice)?.item.name;
      setConfirmation(`Saved. ${String(name)} for ${meal.toLowerCase()}, ${formatDate(date)}. You can change it until ${formatCutoff(p.cutoffAt)}.`);
    } else setConfirmation(null);
  };
  const cancel = async () => {
    const r = await cmd.run((s) => s.cancelSelection(actor, { employeeId: must(actor.employeeId), slotId: p.slotId, serviceDate: date, idempotencyKey: key }));
    setKey(newIdempotencyKey());
    if (r.ok) {
      setChoice(undefined);
      setConfirmation(`Cancelled. You have no ${meal.toLowerCase()} on ${formatDate(date)}.`);
    }
  };

  return (
    <article className="meal-card" aria-labelledby={`h-${groupName}`}>
      <header className="meal-card__header">
        <div>
          <h3 id={`h-${groupName}`} className="card-title">{meal}</h3>
          <p className="muted">Served {formatWindow(p.window)}</p>
        </div>
        <Badge tone={condition.tone} icon={condition.icon}>{condition.label}</Badge>
      </header>

      {p.state !== 'NoService' && p.eligible && p.state !== 'NotPublished' && (
        <p className="cutoff-line" data-locked={p.state !== 'Open' || undefined}>
          <Icon name={p.state === 'Open' ? 'clock' : 'lock'} />
          {p.state === 'Open' ? (
            <span>Order by <span className="num t-strong">{formatCutoff(p.cutoffAt)}</span> <span className="muted num">({formatRemaining(p.cutoffAt - now)})</span></span>
          ) : (
            <span>Cutoff passed at <span className="num">{formatCutoff(p.cutoffAt)}</span>. Changes are locked.</span>
          )}
        </p>
      )}

      {p.state === 'NoService' && <p className="muted">{p.closedReason === 'Not a service day' ? 'The canteen is closed on this day.' : `Closed for ${String(p.closedReason)}.`}</p>}
      {p.state !== 'NoService' && !p.eligible && <p className="muted">Your plan does not include {meal.toLowerCase()} at this location. Ask your corporate admin if this is wrong.</p>}
      {p.state === 'NotPublished' && p.eligible && <p className="muted">The catering team has not published this menu yet.</p>}

      {p.state === 'Finalized' && p.eligible && (
        p.finalizedLine ? (
          <div className="final-line">
            <p className="t-strong">{p.finalizedLine.itemName}</p>
            <OriginBadge origin={p.finalizedLine.origin} />
            <ShareLine share={p.finalizedLine.share} />
          </div>
        ) : <p className="muted">You have no meal for this period.</p>
      )}
      {p.state === 'Locked' && p.eligible && (
        p.selection ? (
          <div className="final-line">
            <p className="t-strong">{p.selection.itemName}</p>
            {p.selection.origin !== 'Employee' && <OriginBadge origin={p.selection.origin} />}
            <ShareLine share={p.selection.share} />
          </div>
        ) : <p className="muted">You did not select a meal. The catering team is finalizing this period.</p>
      )}

      {editable && (
        <fieldset className="options" disabled={cmd.pending}>
          <legend className="visually-hidden">Choose your {meal.toLowerCase()}</legend>
          {p.options.map((o) => {
            const blocked = o.soldOut || o.unavailable;
            return (
              <label key={o.item.id} className="option" data-checked={choice === o.item.id || undefined} data-blocked={blocked || undefined}>
                <input type="radio" name={groupName} value={o.item.id} checked={choice === o.item.id} disabled={blocked} onChange={() => { setChoice(o.item.id); setConfirmation(null); cmd.clear(); }} />
                <span className="option__body">
                  <span className="option__name">{o.item.name}</span>
                  <span className="option__desc">{o.item.description}</span>
                  <span className="option__meta">
                    <ShareLine share={o.share} />
                    {o.unavailable && <Badge tone="danger" icon="slash">Unavailable</Badge>}
                    {!o.unavailable && o.soldOut && <Badge tone="warning" icon="slash">Sold out</Badge>}
                    {!blocked && o.remaining !== null && o.remaining <= 5 && <Badge tone="warning" icon="alert">{o.remaining} left</Badge>}
                    {o.item.tags.map((t) => <span key={t} className="tag">{t}</span>)}
                  </span>
                </span>
                {p.selection?.itemId === o.item.id && <span className="option__current">Your selection</span>}
              </label>
            );
          })}
        </fieldset>
      )}

      <div aria-live="polite" className="meal-card__live">
        {confirmation && <InlineAlert tone="success">{confirmation}</InlineAlert>}
        {cmd.error && <InlineAlert tone="danger" title={cmd.error.code === 'selection.cutoff_passed' ? 'Cutoff has passed' : "Couldn't save"}>{cmd.error.message}</InlineAlert>}
      </div>

      {editable && (dirty || p.selection) && (
        <div className="meal-card__actions">
          {p.selection && !dirty && <Button variant="tertiary" pending={cmd.pending} onClick={fire(cancel)}>Cancel selection</Button>}
          {dirty && (
            <>
              <Button variant="quiet" onClick={() => { setChoice(p.selection?.itemId); cmd.clear(); }}>Undo</Button>
              <Button variant="primary" icon="check" pending={cmd.pending} onClick={fire(save)}>{p.selection ? 'Change selection' : 'Save selection'}</Button>
            </>
          )}
        </div>
      )}
    </article>
  );
}
