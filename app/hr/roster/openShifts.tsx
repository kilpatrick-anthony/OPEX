import type { HrActor } from '@/lib/hrAccess';
import { offersForWeek } from '@/lib/openShifts';
import { rosterAction } from './actions';

type Claim = { id: number; name: string; self: boolean; declined: boolean };
export async function OpenShifts({
  actor,
  store,
  week,
}: {
  actor: HrActor;
  store: number | null;
  week: string;
}) {
  const offers = await offersForWeek(actor, store, week);
  if (!offers.length) return null;
  return (
    <section className="hr-panel">
      <h2 className="font-semibold text-lg">Open shifts · {offers.length}</h2>
      <p className="mt-1 text-sm text-slate-600">
        {store
          ? 'Approval publishes the shift immediately. Review the assigned rate before payroll.'
          : 'Your request needs manager approval. Check My shifts for confirmed hours.'}
      </p>
      {offers.map((offer) => {
        const claims: Claim[] = offer.claims;
        const pending = claims.filter((c) => !c.declined);
        const fields = (
          <>
            <input type="hidden" name="week" value={week} />
            <input type="hidden" name="offer" value={offer.id} />
            <input type="hidden" name="store" value={store ?? ''} />
          </>
        );
        return (
          <article className="border-t mt-4 pt-3" key={offer.id}>
            <h3 className="font-semibold">
              {offer.start_label}–{offer.finish_label}
              {offer.overnight ? ' (+1 day)' : ''}
            </h3>
            <p className="text-sm">
              {offer.name} · {offer.planned_unpaid} min unpaid break
            </p>
            {store ? (
              <>
                {pending.length === 0 && <p className="text-sm mt-2">No pending requests</p>}
                {pending.map((c) => (
                  <form key={c.id} action={rosterAction} className="flex flex-wrap gap-3 items-center mt-3">
                    {fields}
                    <input type="hidden" name="claim" value={c.id} />
                    <span className="mr-auto">{c.name}</span>
                    {c.self ? (
                      <span className="text-sm">Another manager must review</span>
                    ) : (
                      <>
                        <button className="hr-button" name="action" value="assign">
                          Approve & publish
                        </button>
                        <button className="hr-link py-2" name="action" value="pass">
                          Decline
                        </button>
                      </>
                    )}
                  </form>
                ))}
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer">Close without assigning</summary>
                  <form action={rosterAction}>
                    {fields}
                    <button className="py-3 text-rose-700 font-semibold" name="action" value="closeOffer">
                      Confirm closure
                    </button>
                  </form>
                </details>
              </>
            ) : (
              <form className="mt-3 flex flex-wrap items-center gap-3" action={rosterAction}>
                {fields}
                {claims[0]?.declined ? (
                  <span>Request declined</span>
                ) : claims.length ? (
                  <>
                    <input type="hidden" name="claim" value={claims[0].id} />
                    <span>Awaiting approval</span>
                    <button className="hr-link py-2" name="action" value="unclaim">
                      Withdraw request
                    </button>
                  </>
                ) : (
                  <button className="hr-button" name="action" value="claim">
                    Request shift
                  </button>
                )}
              </form>
            )}
          </article>
        );
      })}
    </section>
  );
}
