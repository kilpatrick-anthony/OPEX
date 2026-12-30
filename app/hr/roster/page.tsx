import { HoursReview } from './hours';
import { KioskSettings } from './kiosk/settings';
import { randomUUID } from 'node:crypto';
import { OpenShifts } from './openShifts';
import { Rules } from './rules';
import { ClockIn, Alerts } from './device';
import { policy } from '@/lib/rosterRules';
import { Planning } from './planning';
import { lateMinutes, offset as addDays } from '@/lib/rosterPlanning';
import { ShiftControls } from './controls';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { getHrActor } from '@/lib/hrAccess';
import { attendancePeriods } from '@/lib/hrAttendance';
import { rosterWeek, type Shift } from '@/lib/hrRosterDb';
import { dublinDate } from '@/lib/hrTypes';
import { formId, isDate } from '@/lib/peopleDevelopmentDb';
import { rosterAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { manifest: '/roster.webmanifest', title: 'Roster & time clock' };

const messages = new Map([
  ['limits', 'Employee hours settings saved.'],
  ['limitError', 'Review the hours threshold and employee assignment.'],
  ['offer', 'Open shift posted.'],
  ['claim', 'Shift requested. Awaiting manager approval.'],
  ['unclaim', 'Request withdrawn.'],
  ['assign', 'Shift assigned and published.'],
  ['pass', 'Request declined.'],
  ['closeOffer', 'Open shift closed.'],
  [
    'offerError',
    'Check the shift time, staffing permissions and availability. The shift or request may have changed.',
  ],
  ['entry', 'Holiday hours recorded.'],
  ['entryError', 'Check the available hours, payroll cut-off and unique reference. Refresh before retrying.'],
  ['clearSeries', 'Removed the remaining dates in this series.'],
  ['radius', 'Clock-in location saved.'],
  ['coverage', 'Coverage rule updated.'],
  [
    'checkIn',
    'Clock-in unsuccessful. Refresh and check your shift time and precise location. Contact your lead if needed.',
  ],
  ['holiday', 'Holiday request submitted.'],
  ['grant', 'Holiday approved.'],
  ['decline', 'Holiday declined.'],
  ['retract', 'Request withdrawn.'],
  ['budget', 'Budget saved.'],
  ['move', 'Draft moved. Verify the rate.'],
  ['template', 'Template saved.'],
  ['duplicate', 'Choose a unique template name for a non-empty week.'],
  ['apply', 'Template added as drafts.'],
  ['copy', 'Previous week copied into drafts.'],
  [
    'conflict',
    'No shifts changed. Check for an empty source, past times, overlaps, employee assignments or unavailable dates.',
  ],
  ['break', 'Break started.'],
  ['resume', 'Break ended.'],
  ['approve', 'Hours approved.'],
  ['correct', 'Correction sent for review.'],
  ['reject', 'Correction rejected.'],
  ['swap', 'Swap requested.'],
  ['accept', 'Awaiting manager approval.'],
  ['withdraw', 'Swap cancelled.'],
  ['exchange', 'Shifts exchanged. Recheck both rates.'],
  ['rate', 'Shift rate saved.'],
  ['away', 'Unavailable date added.'],
  ['available', 'Unavailable date removed.'],
  ['draft', 'Draft saved. Publish it when ready to share with the employee.'],
  ['publish', 'Published to My shifts.'],
  ['cancel', 'Shift cancelled.'],
  ['in', 'Clocked in.'],
  ['out', 'Clocked out.'],
  [
    'invalid',
    'Check the start date, shift times and employee assignment. Shifts cannot overlap, including at another store.',
  ],
  [
    'stale',
    'Could not apply this change. Check times, availability, overlapping shifts and pending requests, then refresh.',
  ],
  ['retry', 'Could not confirm the change. Refresh and check the shift before retrying.'],
]);

function label(date: string) {
  return new Date(date).toLocaleDateString('en-IE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

function time(value: string) {
  return new Date(value).toLocaleTimeString('en-IE', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Europe/Dublin',
  });
}

function punchTime(value: string, day: string) {
  const localDay = dublinDate(new Date(value));
  return localDay === day ? time(value) : `${label(localDay)} ${time(value)}`;
}

function ShiftRow({
  shift,
  store,
  week,
  busy,
  director,
  self,
}: {
  director: boolean;
  self: boolean;
  shift: Shift;
  store?: number;
  week: string;
  busy: boolean;
}) {
  const { clock_in: started, clock_out: finished } = shift;
  const late = lateMinutes(shift);
  const elapsed =
    started && finished ? Math.floor((Date.parse(finished) - Date.parse(started)) / 60000) : null;
  const ended = new Date(shift.ends).getTime() <= Date.now();
  const status = finished
    ? 'Complete'
    : started
      ? 'Clocked in'
      : !shift.published
        ? 'Draft'
        : ended
          ? 'No clock-in'
          : 'Published';
  return (
    <article className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 py-4">
      <div>
        <h3 className="font-semibold">{store ? shift.name : shift.store}</h3>
        <p className="text-lg tabular-nums">
          {time(shift.starts)} – {time(shift.ends)}
          {dublinDate(new Date(shift.ends)) !== shift.day && <small> next day</small>}
        </p>
        <p className="text-sm text-slate-600">
          {status}
          {started && ` · In ${punchTime(started, shift.day)}`}
          {shift.kiosk_in && ' (kiosk)'}
          {finished && ` · Out ${punchTime(finished, shift.day)}`}
          {shift.kiosk_out && ' (kiosk)'}
        </p>
        {late !== null && late > 0 && (
          <p className="text-sm font-medium text-amber-800">
            {late} min late · {shift.approved_at ? 'Approved start' : 'Pending review'}
          </p>
        )}
        {elapsed !== null && (
          <p className="text-sm text-slate-600">
            {Math.floor(elapsed / 60)}h {elapsed % 60}m elapsed before breaks
          </p>
        )}
      </div>
      <form action={rosterAction} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="week" value={week} />
        <input type="hidden" name="id" value={shift.id} />
        <input type="hidden" name="version" value={shift.version} />
        {store ? (
          <>
            <input type="hidden" name="store" value={store} />
            {!shift.published && !ended && (
              <button className="hr-button" name="action" value="publish">
                Publish
              </button>
            )}
            {!started && !shift.swap_state && (!ended || !shift.published) && (
              <details>
                <summary className="cursor-pointer py-3 text-sm text-slate-600">Cancel shift</summary>
                <button name="action" value="cancel" className="py-3 text-sm font-semibold text-rose-700">
                  Confirm cancellation
                </button>
              </details>
            )}
          </>
        ) : (
          !finished &&
          !shift.correction &&
          !shift.swap_state &&
          !shift.on_break &&
          (started || (shift.can_start && !busy)) &&
          (!started && shift.restricted ? (
            <ClockIn />
          ) : (
            <button className="hr-button min-h-12" name="action" value={started ? 'out' : 'in'}>
              {started ? 'Clock out' : 'Clock in'}
            </button>
          ))
        )}
      </form>
      <ShiftControls shift={shift} store={store} week={week} director={director} self={self} />
    </article>
  );
}

export default async function Roster({
  searchParams,
}: {
  searchParams: { date?: string; store?: string; result?: string };
}) {
  const actor = await getHrActor();
  if (!actor || (!actor.personId && !actor.isDirector && !actor.stores.length)) redirect('/hr');
  const today = dublinDate();
  const date =
    searchParams.date && isDate(searchParams.date) && /^20\d\d-/.test(searchParams.date)
      ? searchParams.date
      : today;
  const { weekStart, weekEnd } = attendancePeriods(date);
  const { stores, store, people, shifts, unavailable } = await rosterWeek(
    actor,
    formId(searchParams.store),
    weekStart,
    weekEnd,
  );
  const settings = await policy();
  const week = shifts.filter((row) => row.day >= weekStart && row.day <= weekEnd);
  const outside = shifts.filter((row) => row.day < weekStart || row.day > weekEnd);
  const busy = shifts.some((row) => row.clock_in && !row.clock_out);
  const minutes = week.reduce(
    (total, row) => total + (Date.parse(row.ends) - Date.parse(row.starts)) / 60000,
    0,
  );
  const href = (day: string) => `/hr/roster?date=${day}&store=${store?.id ?? ''}`;
  const renderShift = (shift: Shift) => (
    <ShiftRow
      key={shift.id}
      shift={shift}
      store={store?.id}
      week={weekStart}
      busy={busy}
      director={actor.isDirector}
      self={actor.personId === shift.person_id}
    />
  );
  const message = messages.get(searchParams.result ?? '');
  return (
    <StaffInputShell title="Roster & time clock" description="All times are local to Ireland.">
      {message && (
        <p role="status" className="rounded-xl border bg-white p-3 text-sm">
          {message}
        </p>
      )}
      {stores.length > 0 && (
        <form className="flex flex-wrap items-end gap-2" action="/hr/roster">
          <input type="hidden" name="date" value={weekStart} />
          <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium">
            View
            <select
              name="store"
              key={store?.id ?? 0}
              defaultValue={store?.id ?? ''}
              className="min-h-11 w-full rounded-xl border bg-white px-3"
            >
              {actor.personId && <option value="">My shifts</option>}
              {stores.map((s) => (
                <option value={s.id} key={s.id}>
                  {s.name} · Team
                </option>
              ))}
            </select>
          </label>
          <button className="hr-button min-h-11">Show</button>
        </form>
      )}
      {!store &&
        outside.map((row) => (
          <section key={row.id} className="hr-panel">
            <h2 className="font-semibold">{label(row.day)} · Outside this week</h2>
            {renderShift(row)}
          </section>
        ))}
      <section className="hr-panel">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">{store?.name ?? 'My shifts'}</h2>
            <p className="text-sm text-slate-600">
              {label(weekStart)} – {label(weekEnd)} {weekEnd.slice(0, 4)}
            </p>
          </div>
          <nav className="flex gap-2 text-sm font-medium" aria-label="Roster week">
            <Link className="rounded-xl border px-3 py-3" href={href(addDays(weekStart, -7))}>
              ← Prev
            </Link>
            <Link className="rounded-xl border px-3 py-3" href={href(today)}>
              This week
            </Link>
            <Link className="rounded-xl border px-3 py-3" href={href(addDays(weekStart, 7))}>
              Next →
            </Link>
          </nav>
        </div>
        <p className="mt-4 text-sm font-medium">
          {week.length} shifts · {Math.floor(minutes / 60)}h {minutes % 60}m scheduled before breaks
          {store && ` · ${week.filter((row) => !row.published).length} drafts included`}
        </p>
        {!store && (
          <p className="mt-2 text-sm text-slate-600">
            Clock-in opens{' '}
            {settings.early ? `${settings.early} minutes before each shift` : 'at the shift start'}. Refresh
            this page when you’re ready to start.
          </p>
        )}
        {store && actor.isDirector && (
          <Link className="hr-link inline-block py-3" href={`/hr/payroll?date=${weekStart}&stores=${store.id}`}>
            Prepare weekly payroll
          </Link>
        )}
        {!store && settings.alerts && <Alerts />}
        {store && weekEnd >= today && (
          <details key={`${store.id}-${weekStart}`} className="mt-4">
            <summary className="hr-button cursor-pointer">+ Add shift</summary>
            {people.length ? (
              <form action={rosterAction} className="hr-form">
                <input type="hidden" name="store" value={store.id} />
                <input type="hidden" name="week" value={weekStart} />
                <label>
                  Employee
                  <select required name="person" defaultValue="">
                    <option value="" disabled>
                      Choose employee
                    </option>
                    <option value="open">Open shift · invite requests</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Shift date
                  <input
                    type="date"
                    required
                    name="day"
                    min={today}
                    defaultValue={weekStart < today ? today : weekStart}
                  />
                </label>
                <label>
                  Start
                  <input type="time" required name="from" />
                </label>
                <label>
                  Finish
                  <input type="time" required name="to" />
                </label>
                <label>
                  Planned unpaid minutes
                  <input type="number" name="planned" min="0" max="1440" required defaultValue="0" />
                </label>
                <p className="text-sm text-slate-600">An earlier finish time schedules an overnight shift.</p>
                <input type="hidden" name="requestKey" value={randomUUID()} />
                <p className="text-sm">
                  Choosing an open shift invites staff immediately. Named shifts are saved as drafts.
                </p>
                <button className="hr-button justify-center" name="action" value="draft">
                  Save shift
                </button>
              </form>
            ) : (
              <p className="mt-3">No active employees assigned to this store.</p>
            )}
          </details>
        )}
      </section>
      {weekEnd >= today && <OpenShifts actor={actor} store={store?.id ?? null} week={weekStart} />}
      <KioskSettings key={store?.id ?? 0} store={store?.id ?? null} />
      {store && <HoursReview actor={actor} store={store.id} week={weekStart} />}
      <Rules actor={actor} week={weekStart} store={store?.id ?? null} />
      <Planning actor={actor} week={weekStart} store={store?.id ?? null} rows={week} people={people} />
      <details className="hr-panel">
        <summary className="cursor-pointer font-semibold">
          Availability · {unavailable.length} unavailable dates
        </summary>
        {!store && weekEnd >= today && (
          <form action={rosterAction} className="hr-form">
            <input type="hidden" name="week" value={weekStart} />
            <label>
              Unavailable all day
              <input
                name="day"
                type="date"
                min={today > weekStart ? today : weekStart}
                max={weekEnd}
                required
              />
            </label>
            <label>
              Repeat weekly until (optional, up to one year)
              <input type="date" name="until" min={today} />
            </label>
            <button className="hr-button" name="action" value="away">
              Mark unavailable
            </button>
            <p className="text-sm">For existing shifts, request a swap or speak to your store lead.</p>
          </form>
        )}
        {unavailable.map((entry, i) => (
          <form key={i} action={rosterAction} className="flex items-center justify-between gap-3 pt-3">
            <p>
              {label(entry.day)} · {entry.name}
              {entry.recurring ? ' · Weekly' : ''}
            </p>
            <input type="hidden" name="week" value={weekStart} />
            <input type="hidden" name="day" value={entry.day} />
            {!store && entry.recurring && entry.day >= today && (
              <button className="hr-link py-2" name="action" value="clearSeries">
                Remove this and future dates
              </button>
            )}
            {!store && entry.day >= today && (
              <button className="hr-link py-2" name="action" value="available">
                Remove
              </button>
            )}
          </form>
        ))}
      </details>
      {!week.length && (
        <p className="hr-panel">
          {store ? 'No shifts scheduled this week.' : 'No published shifts this week.'}
        </p>
      )}
      {Array.from(new Set(week.map((row) => row.day))).map((day) => (
        <section key={day} className="hr-panel">
          <h2 className="mb-3 font-semibold">
            {label(day)}
            {day === today && ' · Today'}
          </h2>
          {week.filter((row) => row.day === day).map(renderShift)}
        </section>
      ))}
    </StaffInputShell>
  );
}
