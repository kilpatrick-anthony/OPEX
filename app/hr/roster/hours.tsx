import type { HrActor } from '@/lib/hrAccess';
import { hoursForStore } from '@/lib/hourReview';
import { rosterAction } from './actions';

function duration(minutes: number) {
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
export async function HoursReview({ actor, store, week }: { actor: HrActor; store: number; week: string }) {
  const team = await hoursForStore(actor, store, week);
  if (!team.length) return null;
  const flagged = team.filter((p) => p.warnings.length || p.plannedExtra || p.approvedExtra);
  return (
    <details className="hr-panel" open={flagged.length > 0}>
      <summary className="cursor-pointer font-semibold">
        Hours & overtime · {flagged.length} to review
      </summary>
      <p className="my-3 text-sm text-slate-600">
        All stores, by rostered start date. Plans include drafts. Check split shifts, paid breaks, break
        timing and weekly rest separately. Overtime flags use the current review threshold and never change
        pay.
      </p>
      {team.map((p) => (
        <article key={p.id} className="border-t py-3 text-sm">
          <h3 className="font-semibold">{p.name}</h3>
          <p>
            Planned {duration(p.scheduled)} · Approved{' '}
            {p.pending && p.approved === 0 ? 'pending' : duration(p.approved)}
            {p.pending > 0 && ` · ${p.pending} unapproved`}
          </p>
          <p>
            {p.limit === null
              ? 'Overtime threshold unset'
              : `Over ${duration(p.limit)} · ${duration(p.plannedExtra!)} planned · ${p.pending && p.approved === 0 ? 'approval pending' : duration(p.approvedExtra!) + ' approved so far'}`}
          </p>
          {p.warnings.map((w) => (
            <p className="mt-1 text-amber-900" key={w}>
              {w}
            </p>
          ))}
          {actor.isDirector && (
            <details>
              <summary className="hr-link py-2 cursor-pointer">
                Review settings · {p.adult ? '18th birthday saved' : 'General checks only'}
              </summary>
              <form action={rosterAction} className="hr-form">
                <input type="hidden" name="person" value={p.id} />
                <input type="hidden" name="store" value={store} />
                <input type="hidden" name="week" value={week} />
                <label>
                  Weekly overtime threshold in hours
                  <input
                    name="hours"
                    type="number"
                    step="0.01"
                    min="0.01"
                    max="168"
                    defaultValue={p.limit === null ? '' : +(p.limit / 60).toFixed(2)}
                  />
                </label>
                <label>
                  18th birthday for staff aged 16–17
                  <input type="date" name="adult" defaultValue={p.adult ?? ''} />
                </label>
                <button className="hr-button" name="action" value="limits">
                  Save employee settings
                </button>
              </form>
            </details>
          )}
        </article>
      ))}
      <a
        className="hr-link text-sm"
        href="https://www.workplacerelations.ie/en/what_you_should_know/hours-and-wages/working_hours/"
      >
        WRC working hours
      </a>
    </details>
  );
}
