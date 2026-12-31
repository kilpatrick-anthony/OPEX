import type { Shift } from '@/lib/hrRosterDb';
import { paidMinutes, plannedMinutes } from '@/lib/shiftReview';
import { dublinDate } from '@/lib/hrTypes';
import { rosterAction } from './actions';

function local(value: string) {
  const date = new Date(value);
  return (
    dublinDate(date) +
    'T' +
    date.toLocaleTimeString('en-IE', {
      timeZone: 'Europe/Dublin',
      hourCycle: 'h23',
      hour: '2-digit',
      minute: '2-digit',
    })
  );
}
const stamp = (value: string) => local(value).replace('T', ' ');
const money = (cents: number) =>
  (cents / 100).toLocaleString('en-IE', { style: 'currency', currency: 'EUR' });

export function ShiftControls({
  shift,
  week,
  store,
  director,
  self,
}: {
  shift: Shift;
  week: string;
  store?: number;
  director: boolean;
  self: boolean;
}) {
  const hidden = (
    <>
      <input type="hidden" name="id" value={shift.id} />
      <input type="hidden" name="version" value={shift.version} />
      <input type="hidden" name="week" value={week} />
      {store && <input type="hidden" name="store" value={store} />}
    </>
  );
  const pending = shift.correction;
  const future = Date.parse(shift.starts) > Date.now();
  const paid = paidMinutes(shift);
  const review = store && !self;
  const swap = shift.swap_state;
  return (
    <div className="w-full min-w-0 space-y-2 text-sm">
      <p className="text-slate-600">
        Shift #{shift.id} · {shift.planned_unpaid} min planned unpaid
      </p>
      {shift.breaks.map((b) => (
        <p key={b.start}>
          Break {stamp(b.start)} – {stamp(b.end)}
        </p>
      ))}
      {shift.breaks.length > 0 && (
        <p>
          Recorded break time ·{' '}
          {Math.round(
            shift.breaks.reduce((sum, b) => sum + Date.parse(b.end) - Date.parse(b.start), 0) / 60000,
          )}{' '}
          min
        </p>
      )}
      {shift.rejected && !pending && !shift.approved_at && (
        <p className="text-rose-700">Correction declined. Review the times with your manager.</p>
      )}
      {shift.on_break && <p>On break since {stamp(shift.on_break)}</p>}
      {paid !== null && (
        <p className="font-semibold text-emerald-800">
          Approved · {Math.floor(paid / 60)}h {paid % 60}m · {shift.unpaid} min unpaid
        </p>
      )}
      {!store && shift.clock_in && !shift.clock_out && !pending && (
        <form action={rosterAction}>
          {hidden}
          <button className="hr-button" name="action" value={shift.on_break ? 'resume' : 'break'}>
            {shift.on_break ? 'End break' : 'Start break'}
          </button>
        </form>
      )}
      {pending && (
        <p className="rounded-xl bg-amber-50 p-3">
          Correction requested · {stamp(pending.start)} – {stamp(pending.end)} · {pending.unpaid} min unpaid ·{' '}
          {pending.reason}
        </p>
      )}
      {!store && !future && !pending && !shift.approved_at && !swap && (
        <details>
          <summary className="hr-link cursor-pointer py-3">Request a time correction</summary>
          <form action={rosterAction} className="hr-form">
            {hidden}
            <label>
              Actual start
              <input
                type="datetime-local"
                name="start"
                required
                defaultValue={shift.clock_in ? local(shift.clock_in) : ''}
              />
            </label>
            <label>
              Actual finish
              <input
                type="datetime-local"
                name="end"
                required
                defaultValue={shift.clock_out ? local(shift.clock_out) : ''}
              />
            </label>
            <label>
              Unpaid minutes
              <input type="number" min="0" max="1440" name="unpaid" required />
            </label>
            <label>
              Reason
              <input name="reason" maxLength={250} required />
            </label>
            <p>Submit after finishing. Clock controls pause until review.</p>
            <button name="action" value="correct" className="hr-button">
              Request correction
            </button>
          </form>
        </details>
      )}
      {review && !shift.approved_at && (pending || shift.clock_out) && (
        <form action={rosterAction} className="hr-form">
          {hidden}
          {!pending && (
            <label>
              Confirmed unpaid minutes (0 if paid)
              <input type="number" name="unpaid" min="0" max="1440" required />
            </label>
          )}
          <button className="hr-button" name="action" value="approve">
            {pending ? 'Approve corrected hours' : 'Approve hours'}
          </button>
          {pending && (
            <button name="action" value="reject" className="hr-link">
              Reject correction
            </button>
          )}
        </form>
      )}
      {!store && !swap && future && !shift.clock_in && (
        <details>
          <summary className="hr-link cursor-pointer py-3">Request swap</summary>
          <form action={rosterAction} className="hr-form">
            {hidden}
            <p>
              Share your code only with the colleague you’re swapping with. Your code is{' '}
              <strong className="select-all font-mono">{shift.swap_code}</strong>
            </p>
            <label>
              Colleague’s swap code at this store
              <input name="partner" autoComplete="off" maxLength={12} minLength={12} required />
            </label>
            <button className="hr-button" name="action" value="swap">
              Request swap
            </button>
          </form>
        </details>
      )}
      {swap && shift.swap_start && shift.swap_end && (
        <form action={rosterAction} className="flex flex-wrap items-center gap-3 bg-slate-50 p-3">
          {hidden}
          <p className="w-full">
            Swap with #{shift.swap_id} · {stamp(shift.swap_start)} – {stamp(shift.swap_end)} ·{' '}
            {swap === 'accepted' ? 'Awaiting manager' : 'Awaiting colleague'}
          </p>
          {!store && swap === 'received' && future && (
            <button name="action" value="accept" className="hr-button">
              Accept swap
            </button>
          )}
          {review && swap === 'accepted' && future && (
            <button className="hr-button" name="action" value="exchange">
              Approve swap
            </button>
          )}
          <button name="action" value="withdraw" className="hr-link py-3">
            Cancel swap
          </button>
        </form>
      )}
      {director && store && (
        <details>
          <summary className="cursor-pointer py-2 font-semibold">
            {shift.rate_cents ? money(shift.rate_cents) + '/h' : 'Set hourly rate'} · Director
          </summary>
          <form action={rosterAction} className="hr-form">
            {hidden}
            <label>
              Verified gross hourly rate (€)
              <input
                type="number"
                name="rate"
                min="0.01"
                step="0.01"
                required
                defaultValue={shift.rate_cents ? shift.rate_cents / 100 : ''}
              />
            </label>
            <button className="hr-button" name="action" value="rate">
              Save shift rate
            </button>
          </form>
        </details>
      )}
    </div>
  );
}

export function WeekReview({
  budget,
  week,
  store,
  rows,
  director,
}: {
  week: string;
  store: number;
  rows: Shift[];
  budget?: number;
  director: boolean;
}) {
  const approved = rows.filter((s) => paidMinutes(s) !== null);
  const planned = summary(rows, plannedMinutes);
  const actual = summary(approved, paidMinutes);
  function summary(list: Shift[], minutes: (row: Shift) => number | null) {
    const hours = list.reduce((sum, row) => sum + (minutes(row) ?? 0), 0) / 60;
    const cost = list.reduce(
      (sum, row) => sum + Math.round(((minutes(row) ?? 0) * (row.rate_cents ?? 0)) / 60),
      0,
    );
    const missing = list.filter((row) => !row.rate_cents).length;
    const amount = missing ? `${missing} rates pending` : money(cost);
    return {
      count: list.length,
      cost,
      missing,
      label: list.length ? hours.toFixed(2) + ' h' + (director ? ' · ' + amount : '') : 'Pending',
    };
  }
  return (
    <section className="hr-panel space-y-3">
      <h2 className="font-semibold">Weekly hours {director && '& gross labour cost'}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-slate-50 p-3">
          Planned including drafts<p className="text-lg font-semibold">{planned.label}</p>
        </div>
        <div className="rounded-xl bg-emerald-50 p-3">
          Approved actual · {approved.length}/{rows.length} shifts
          <p className="text-lg font-semibold">{actual.label}</p>
        </div>
      </div>
      {director && (
        <>
          {budget !== undefined && (
            <div className="space-y-1 text-sm">
              <p>Weekly budget · {money(budget)}</p>
              {[
                { name: 'Plan', ...planned },
                { name: 'Approved', ...actual },
              ].map((item) =>
                !item.count ? null : item.cost > budget ? (
                  <p
                    key={item.name}
                    role="alert"
                    className="rounded-xl bg-rose-50 p-3 font-semibold text-rose-800"
                  >
                    {item.name} exceeds budget by {item.missing ? 'at least ' : ''}
                    {money(item.cost - budget)}
                  </p>
                ) : item.missing ? (
                  <p key={item.name}>{item.name} · Check missing rates before confirming spend.</p>
                ) : (
                  <p key={item.name}>
                    {item.name} · {money(budget - item.cost)} remaining
                  </p>
                ),
              )}
            </div>
          )}
          <details>
            <summary className="cursor-pointer py-2 font-semibold">
              {budget === undefined ? 'Set' : 'Edit'} weekly budget
            </summary>
            <form action={rosterAction} className="hr-form">
              <input type="hidden" name="store" value={store} />
              <input type="hidden" name="week" value={week} />
              <label>
                Gross labour budget (€)
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="9999999.99"
                  name="amount"
                  required
                  defaultValue={budget === undefined ? '' : budget / 100}
                />
              </label>
              <button name="action" value="budget" className="hr-button">
                Save budget
              </button>
            </form>
          </details>
        </>
      )}
      {director && approved.length > 0 && (
        <a className="hr-link inline-block py-2" href={`/hr/roster/payroll?date=${week}&store=${store}`}>
          Download approved hours CSV
        </a>
      )}
    </section>
  );
}
