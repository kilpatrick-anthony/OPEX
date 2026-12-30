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
export const metadata = { title: 'Roster & time clock' };

const messages = new Map([
  ['draft', 'Draft saved. Publish it when ready to share with the employee.'],
  ['publish', 'Published to My shifts.'],
  ['cancel', 'Shift cancelled.'],
  ['in', 'Clocked in.'],
  ['out', 'Clocked out.'],
  ['invalid', 'Check the start date, shift times and employee assignment. Shifts cannot overlap, including at another store.'],
  ['stale', 'Shift unavailable or already updated. Check the latest times below.'],
  ['retry', 'Could not confirm the change. Refresh and check the shift before retrying.'],
]);

function addDays(date: string, days: number) {
  const value = new Date(date);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function label(date: string) {
  return new Date(date).toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

function time(value: string) {
  return new Date(value).toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Dublin' });
}

function punchTime(value: string, day: string) {
  const localDay = dublinDate(new Date(value));
  return localDay === day ? time(value) : `${label(localDay)} ${time(value)}`;
}

function ShiftRow({ shift, store, week, busy }: { shift: Shift; store?: number; week: string; busy: boolean }) {
  const { clock_in: started, clock_out: finished } = shift;
  const elapsed = started && finished ? Math.floor((Date.parse(finished) - Date.parse(started)) / 60000) : null;
  const ended = new Date(shift.ends).getTime() <= Date.now();
  const status = finished ? 'Complete' : started ? 'Clocked in' : !shift.published ? 'Draft' : ended ? 'No clock-in' : 'Published';
  return <article className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 py-4">
    <div>
      <h3 className="font-semibold">{store ? shift.name : shift.store}</h3>
      <p className="text-lg tabular-nums">{time(shift.starts)} – {time(shift.ends)}
        {dublinDate(new Date(shift.ends)) !== shift.day && <small> next day</small>}
      </p>
      <p className="text-sm text-slate-600">{status}
        {started && ` · In ${punchTime(started, shift.day)}`}{finished && ` · Out ${punchTime(finished, shift.day)}`}
      </p>
      {elapsed !== null && <p className="text-sm text-slate-600">{Math.floor(elapsed/60)}h {elapsed%60}m elapsed before breaks</p>}
    </div>
    <form action={rosterAction} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="week" value={week}/>
      <input type="hidden" name="id" value={shift.id}/>
      {store ? <>
        <input type="hidden" name="store" value={store}/>
        {!shift.published && !ended && <button className="hr-button" name="action" value="publish">Publish</button>}
        {!started && (!ended || !shift.published) && <details>
          <summary className="cursor-pointer py-3 text-sm text-slate-600">Cancel shift</summary>
          <button name="action" value="cancel" className="py-3 text-sm font-semibold text-rose-700">Confirm cancellation</button>
        </details>}
      </> : !finished && (started || (shift.can_start && !busy)) &&
        <button className="hr-button min-h-12" name="action" value={started ? 'out' : 'in'}>{started ? 'Clock out' : 'Clock in'}</button>}
    </form>
  </article>;
}

export default async function Roster({ searchParams }: { searchParams: { date?: string; store?: string; result?: string } }) {
  const actor = await getHrActor();
  if (!actor || (!actor.personId && !actor.isDirector && !actor.stores.length)) redirect('/hr');
  const today = dublinDate();
  const date = searchParams.date && isDate(searchParams.date) && /^20\d\d-/.test(searchParams.date) ? searchParams.date : today;
  const { weekStart, weekEnd } = attendancePeriods(date);
  const { stores, store, people, shifts } = await rosterWeek(actor, formId(searchParams.store), weekStart, weekEnd);
  const week = shifts.filter(row => row.day >= weekStart && row.day <= weekEnd);
  const outside = shifts.filter(row => row.day < weekStart || row.day > weekEnd);
  const busy = shifts.some(row => row.clock_in && !row.clock_out);
  const minutes = week.reduce((total, row) => total + (Date.parse(row.ends) - Date.parse(row.starts)) / 60000, 0);
  const href = (day: string) => `/hr/roster?date=${day}&store=${store?.id ?? ''}`;
  const renderShift = (shift: Shift) => <ShiftRow key={shift.id} shift={shift} store={store?.id} week={weekStart} busy={busy}/>;
  const message = messages.get(searchParams.result ?? '');
  return <StaffInputShell title="Roster & time clock" description="All times are local to Ireland.">
    {message && <p role="status" className="rounded-xl border bg-white p-3 text-sm">{message}</p>}
    {stores.length > 0 && <form className="flex flex-wrap items-end gap-2" action="/hr/roster">
      <input type="hidden" name="date" value={weekStart}/>
      <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium">View
        <select name="store" key={store?.id ?? 0} defaultValue={store?.id ?? ''} className="min-h-11 w-full rounded-xl border bg-white px-3">
          {actor.personId && <option value="">My shifts</option>}
          {stores.map(s => <option value={s.id} key={s.id}>{s.name} · Team</option>)}
        </select>
      </label>
      <button className="hr-button min-h-11">Show</button>
    </form>}
    {!store && outside.map(row => <section key={row.id} className="hr-panel"><h2 className="font-semibold">{label(row.day)} · Outside this week</h2>{renderShift(row)}</section>)}
    <section className="hr-panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">{store?.name ?? 'My shifts'}</h2>
          <p className="text-sm text-slate-600">{label(weekStart)} – {label(weekEnd)} {weekEnd.slice(0,4)}</p>
        </div>
        <nav className="flex gap-2 text-sm font-medium" aria-label="Roster week">
          <Link className="rounded-xl border px-3 py-3" href={href(addDays(weekStart,-7))}>← Prev</Link>
          <Link className="rounded-xl border px-3 py-3" href={href(today)}>This week</Link>
          <Link className="rounded-xl border px-3 py-3" href={href(addDays(weekStart,7))}>Next →</Link>
        </nav>
      </div>
      <p className="mt-4 text-sm font-medium">{week.length} shifts · {Math.floor(minutes/60)}h {minutes%60}m scheduled before breaks
        {store && ` · ${week.filter(row => !row.published).length} drafts included`}
      </p>
      {!store && <p className="mt-2 text-sm text-slate-600">Clock-in opens one hour before each shift. Refresh this page when you’re ready to start.</p>}
      {store && weekEnd >= today && <details key={`${store.id}-${weekStart}`} className="mt-4">
        <summary className="hr-button cursor-pointer">+ Add shift</summary>
        {people.length ? <form action={rosterAction} className="hr-form">
          <input type="hidden" name="store" value={store.id}/>
          <input type="hidden" name="week" value={weekStart}/>
          <label>Employee<select required name="person" defaultValue="">
            <option value="" disabled>Choose employee</option>
            {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></label>
          <label>Shift date<input type="date" required name="day" min={today} defaultValue={weekStart < today ? today : weekStart}/></label>
          <label>Start<input type="time" required name="from"/></label>
          <label>Finish<input type="time" required name="to"/></label>
          <p className="text-sm text-slate-600">An earlier finish time schedules an overnight shift.</p>
          <button className="hr-button justify-center" name="action" value="draft">Save draft</button>
        </form> : <p className="mt-3">No active employees assigned to this store.</p>}
      </details>}
    </section>
    {!week.length && <p className="hr-panel">{store ? 'No shifts scheduled this week.' : 'No published shifts this week.'}</p>}
    {Array.from(new Set(week.map(row => row.day))).map(day => (
      <section key={day} className="hr-panel">
        <h2 className="mb-3 font-semibold">{label(day)}{day === today && ' · Today'}</h2>
        {week.filter(row => row.day === day).map(renderShift)}
      </section>
    ))}
  </StaffInputShell>;
}
