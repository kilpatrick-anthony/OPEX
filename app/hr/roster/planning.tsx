import type { HrActor } from '@/lib/hrAccess';
import type { Shift } from '@/lib/hrRosterDb';
import { lateMinutes, offset, planningData } from '@/lib/rosterPlanning';
import { dublinDate } from '@/lib/hrTypes';
import { rosterAction } from './actions';
import { Board, LiveTeam } from './board';
import { WeekReview } from './controls';

const clock = (value: string) =>
  new Date(value).toLocaleTimeString('en-IE', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Europe/Dublin',
  });

export async function Planning({
  actor,
  store,
  week,
  rows,
  people,
}: {
  actor: HrActor;
  store: number | null;
  week: string;
  rows: Shift[];
  people: { id: number; name: string }[];
}) {
  const { leave, templates, budget } = await planningData(actor, store, week);
  const today = dublinDate();
  const fields = (
    <>
      <input type="hidden" name="week" value={week} />
      {store && <input type="hidden" name="store" value={store} />}
    </>
  );
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = offset(week, i);
    return {
      day,
      label: new Date(day).toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', timeZone: 'UTC' }),
    };
  });
  const cards = rows.map((s) => ({
    id: s.id,
    version: s.version,
    day: s.day,
    person: s.person_id,
    name: s.name,
    published: s.published,
    hours: clock(s.starts) + '–' + clock(s.ends) + (dublinDate(new Date(s.ends)) !== s.day ? ' +1' : ''),
  }));
  const pending = leave.filter((l) => l.status === 'pending').length;
  return (
    <>
      {store && (
        <>
          <LiveTeam key={store} store={store} />
          <details className="hr-panel" open={days[6].day >= today}>
            <summary className="cursor-pointer font-semibold">Weekly planner</summary>
            {rows.length > 0 && (
              <Board
                key={store + week + cards.map((c) => c.id + '.' + c.version).join(',')}
                store={store}
                week={week}
                days={days}
                cards={cards}
                people={people}
              />
            )}
            <div className="mt-4 flex flex-wrap gap-3">
              {days[6].day >= today && (
                <form action={rosterAction}>
                  {fields}
                  <button className="hr-button" name="action" value="copy">
                    Copy previous week
                  </button>
                </form>
              )}
              {!!templates.length && days[6].day >= today && (
                <form action={rosterAction} className="flex min-w-0 flex-wrap gap-2">
                  {fields}
                  <select
                    aria-label="Saved roster"
                    className="min-w-0 max-w-full rounded-xl border p-2"
                    name="template"
                  >
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                  <button className="hr-button" name="action" value="apply">
                    Apply template
                  </button>
                </form>
              )}
            </div>
            {!!rows.length && (
              <form action={rosterAction} className="hr-form">
                {fields}
                <label>
                  Save week as template
                  <input required name="title" maxLength={80} />
                </label>
                <button className="hr-button" name="action" value="template">
                  Save template
                </button>
              </form>
            )}
            <p className="mt-3 text-sm text-slate-600">
              Copies include drafts and published shifts. Review rates and publish the new drafts
              individually. Any conflict stops the entire copy.
            </p>
          </details>
          <WeekReview store={store} week={week} rows={rows} director={actor.isDirector} budget={budget} />
        </>
      )}
      <details className="hr-panel" open={pending > 0}>
        <summary className="cursor-pointer font-semibold">Holiday requests · {pending} pending</summary>
        {!store && (
          <form action={rosterAction} className="hr-form">
            {fields}
            <label>
              First day
              <input type="date" name="day" min={today} required />
            </label>
            <label>
              Last day inclusive
              <input type="date" name="end" min={today} required />
            </label>
            <button name="action" value="holiday" className="hr-button">
              Request holiday
            </button>
          </form>
        )}
        <p className="my-3 text-sm text-slate-600">
          Approved dates block scheduling at every store. Payroll reviews holiday hours separately.
        </p>
        {leave.map((l) => (
          <form
            action={rosterAction}
            key={l.id}
            className="flex flex-wrap items-center gap-3 border-t py-3 text-sm"
          >
            {fields}
            <input type="hidden" name="id" value={l.id} />
            <p>
              {store && l.name + ' · '}
              {l.first_day} – {l.last_day} · {l.status}
            </p>
            {l.status === 'pending' &&
              (store ? (
                l.person_id === actor.personId ? (
                  <p>Another manager must review.</p>
                ) : (
                  <>
                    {l.conflict ? (
                      <p className="text-amber-800">Resolve scheduled shifts before approval.</p>
                    ) : (
                      <button className="hr-button" name="action" value="grant">
                        Approve
                      </button>
                    )}
                    <button name="action" className="hr-link py-3" value="decline">
                      Decline
                    </button>
                  </>
                )
              ) : (
                <button className="hr-link py-3" name="action" value="retract">
                  Withdraw
                </button>
              ))}
          </form>
        ))}
      </details>
      <Punctuality rows={rows} />
    </>
  );
}

function Punctuality({ rows }: { rows: Shift[] }) {
  const totals = new Map<
    number,
    { name: string; late: number; minutes: number; pending: number; verified: number }
  >();
  for (const shift of rows) {
    if (!shift.published || (!shift.clock_in && Date.parse(shift.starts) > Date.now())) continue;
    const entry = totals.get(shift.person_id) ?? {
      name: shift.name,
      late: 0,
      minutes: 0,
      pending: 0,
      verified: 0,
    };
    const minutes = lateMinutes(shift);
    if (minutes === null || !shift.approved_at) entry.pending++;
    else {
      entry.verified++;
      if (minutes > 0) {
        entry.late++;
        entry.minutes += minutes;
      }
    }
    totals.set(shift.person_id, entry);
  }
  if (!totals.size) return null;
  return (
    <details className="hr-panel">
      <summary className="cursor-pointer font-semibold">Weekly punctuality</summary>
      <p className="my-3 text-sm">
        Approved starts compared with scheduled times to the minute. Missing punches and unapproved hours
        await review.
      </p>
      {[...totals].map(([id, t]) => (
        <p key={id} className="border-t py-2 text-sm">
          <strong>{t.name}</strong> ·{' '}
          {t.verified ? `${t.late} late shifts · ${t.minutes} minutes late` : 'Awaiting approval'} ·{' '}
          {t.pending} pending
        </p>
      ))}
    </details>
  );
}
