import type { HrActor } from '@/lib/hrAccess';
import { scope } from '@/lib/companyServer';
import { rosterDatabase } from '@/lib/hrRosterDb';
import { balances, coverage } from '@/lib/rosterRules';
import { offset } from '@/lib/rosterPlanning';
import { dublinDate } from '@/lib/hrTypes';
import { rosterAction } from './actions';

const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
type Entry = { date: string; ref: string; hours: number };

export async function Rules({ actor, store, week }: { actor: HrActor; store: number | null; week: string }) {
  const sql = await rosterDatabase();
  const [rows, targets, [radius]] = await Promise.all([
    balances(actor, store),
    store ? coverage(actor, store, week) : [],
    store && actor.isDirector
      ? sql`SELECT lat,lng,metres FROM hr_roster_radius WHERE scope=${scope} AND store_id=${store}`
      : [],
  ]);
  const today = dublinDate();
  const fields = (
    <>
      <input type="hidden" name="store" value={store ?? ''} />
      <input type="hidden" name="week" value={week} />
    </>
  );
  const gaps = targets.filter((t) => t.gap);
  return (
    <>
      {store && (
        <section className="hr-panel">
          {gaps.length > 0 && (
            <div className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
              <h2 className="font-semibold">Published shifts below minimum</h2>
              {gaps.map((t) => (
                <p key={t.weekday + t.opens}>
                  {days[t.weekday - 1]} {t.opens}–{t.closes} · First gap at {t.gap} ·{' '}
                  {Number(t.planned) < t.minimum ? 'More cover needed' : 'Covered by drafts'}
                </p>
              ))}
            </div>
          )}
          <details>
            <summary className="cursor-pointer font-semibold">
              Weekly staffing requirements · {targets.length}
            </summary>
            <p className="my-3 text-sm">
              Lowest scheduled headcount in each time window, before breaks. Use the same day and start time
              to update a rule or enter zero to remove it.
            </p>
            {targets.map((t) => (
              <p key={t.weekday + t.opens} className="border-t py-2 text-sm">
                {days[t.weekday - 1]} {t.opens}–{t.closes} · {t.minimum} required · {t.published} published ·{' '}
                {t.planned} including drafts
              </p>
            ))}
            <form className="hr-form" action={rosterAction}>
              {fields}
              <label>
                Day
                <select name="weekday">
                  {days.map((d, i) => (
                    <option key={d} value={i + 1}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                From
                <input type="time" required name="opens" />
              </label>
              <label>
                Until
                <input type="time" required name="closes" />
              </label>
              <label>
                Minimum staff
                <input type="number" name="minimum" required min="0" max="999" />
              </label>
              <button className="hr-button" name="action" value="coverage">
                Save staffing rule
              </button>
            </form>
          </details>
          {actor.isDirector && (
            <details className="mt-4">
              <summary className="cursor-pointer font-semibold">
                Clock-in location · {radius ? radius.metres + ' m' : 'Off'}
              </summary>
              <form className="hr-form" action={rosterAction} key={store}>
                {fields}
                <label>
                  <input type="checkbox" name="enforce" defaultChecked={!!radius} /> Require location at
                  clock-in
                </label>
                <p className="text-sm">
                  Enter the store coordinates. Staff need a location fix within the radius and accurate to
                  that distance. Coordinates from each clock-in are discarded after the check.
                </p>
                <label>
                  Latitude
                  <input type="number" step="any" min="-90" max="90" name="lat" defaultValue={radius?.lat} />
                </label>
                <label>
                  Longitude
                  <input
                    type="number"
                    step="any"
                    min="-180"
                    max="180"
                    name="lng"
                    defaultValue={radius?.lng}
                  />
                </label>
                <label>
                  Radius in metres
                  <input type="number" min="1" max="10000" name="metres" defaultValue={radius?.metres} />
                </label>
                <button className="hr-button" name="action" value="radius">
                  Save location
                </button>
              </form>
            </details>
          )}
        </section>
      )}
      {!!rows.length && (
        <details className="hr-panel">
          <summary className="cursor-pointer font-semibold">
            Projected holiday hours{!store && rows[0].balance != null ? ' · ' + rows[0].balance + ' h' : ''}
          </summary>
          <p className="my-3 text-sm">
            Latest completed payroll week plus approved shifts and confirmed adjustments since then. Holiday
            requests alone do not deduct hours.
          </p>
          {rows.map((r) => (
            <div key={r.id} className="border-t py-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2 font-semibold">
                <span>{r.name}</span>
                <span>{r.balance == null ? 'Pending' : r.balance + ' h'}</span>
              </div>
              {!r.cutoff ? (
                <p>Opening payroll balance required.</p>
              ) : (
                <>
                  <p>
                    {r.cutoff} · {r.opening} h opening · {r.accrued} h earned · {r.delta} h adjustments
                  </p>
                  {!!r.unrated && <p>Accrual rate missing for {r.unrated} approved shifts.</p>}
                  {r.details?.map((e: Entry) => (
                    <p className="break-words" key={e.ref}>
                      {e.date} · {e.ref} · {e.hours} h
                    </p>
                  ))}
                  {store && actor.isDirector && r.balance != null && (
                    <details>
                      <summary className="hr-link cursor-pointer py-2">Record confirmed hours</summary>
                      <form className="hr-form" action={rosterAction}>
                        {fields}
                        <input type="hidden" name="person" value={r.id} />
                        <label>
                          Type
                          <select name="direction">
                            <option value="use">Holiday taken</option>
                            <option value="credit">Restore hours</option>
                          </select>
                        </label>
                        <label>
                          Date
                          <input type="date" name="day" required min={offset(r.cutoff, 1)} max={today} />
                        </label>
                        <label>
                          Hours
                          <input type="number" name="hours" required min="0.01" step="0.01" />
                        </label>
                        <label>
                          Unique reference (visible to employee)
                          <input name="reference" maxLength={100} required />
                        </label>
                        <button className="hr-button" name="action" value="entry">
                          Record hours
                        </button>
                      </form>
                    </details>
                  )}
                </>
              )}
            </div>
          ))}
        </details>
      )}
    </>
  );
}
