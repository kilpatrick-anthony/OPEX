import { randomUUID } from 'node:crypto';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getHrActor } from '@/lib/hrAccess';
import { formId } from '@/lib/peopleDevelopmentDb';
import { StaffInputShell } from '@/app/staff/shell';
import { publish, withdraw, confirmNotice, management, personalNotices } from '@/lib/hrAnnouncements';

const base = '/hr/announcements';
const messages: Record<string, string> = {
  time: 'Choose a future Dublin time outside the hour when the clocks change.',
  invalid: 'Check your permissions and the announcement details.',
  empty: 'No active employees with HR access match that audience.',
  duplicate: 'This announcement was already saved.',
  saved: 'Announcement saved. Check the publication time and recipient list below.',
  withdrawn: 'Announcement withdrawn. Previous responses have been retained.',
  read: 'Your response has been recorded.',
  changed: 'This announcement has changed or your response is already recorded.',
};
async function act(data: FormData) {
  'use server';
  const actor = await getHrActor();
  if (!actor) redirect('/hr');
  const id = formId(String(data.get('id')));
  const action = data.get('action');
  let result = 'changed';
  if (action === 'publish') result = await publish(actor, data);
  if (action === 'read' && id && (await confirmNotice(actor, id, data.has('ack')))) result = 'read';
  if (action === 'withdraw' && id && data.has('confirm') && (await withdraw(actor, id))) result = 'withdrawn';
  revalidatePath('/hr', 'layout');
  redirect(base + '?result=' + result);
}

const dateFormat = new Intl.DateTimeFormat('en-IE', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Dublin',
});
function stamp(value: string) {
  return dateFormat.format(new Date(value));
}
type Recipient = { person: number; name: string; active: boolean; at: string | null };

export default async function Announcements({ searchParams: q }: { searchParams: { result?: string } }) {
  const actor = await getHrActor();
  if (!actor) redirect('/hr');
  const [mine, { stores, notices }] = await Promise.all([personalNotices(actor), management(actor)]);
  const manage = actor.isDirector || actor.stores.length > 0;
  return (
    <StaffInputShell
      title="Staff announcements"
      description="Read workplace updates and confirm required notices. Times are shown in Dublin time."
    >
      {q.result && Object.hasOwn(messages, q.result) && (
        <p className="hr-panel" role="status">
          {messages[q.result]}
        </p>
      )}
      {manage && (
        <>
          <div className="flex flex-wrap justify-between gap-3">
            <a className="hr-link" href="#manage">
              Manage announcements ↓
            </a>
            {actor.personId && (
              <a href="#mine" className="hr-link">
                My notices ↓
              </a>
            )}
          </div>
          <details className="hr-panel">
            <summary className="cursor-pointer font-semibold">Create announcement</summary>
            <form action={act} className="hr-form">
              <input type="hidden" name="key" value={randomUUID()} />
              <label>
                Audience
                <select name="store" required defaultValue="">
                  <option value="" disabled>
                    Choose an audience
                  </option>
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · home store
                    </option>
                  ))}
                  {actor.isDirector && <option value="all">All staff including field based</option>}
                </select>
              </label>
              <label>
                Publish in Dublin time
                <input type="datetime-local" name="publish" />
                Leave blank to publish now.
              </label>
              <label className="sm:col-span-2">
                Title
                <input name="title" maxLength={120} required />
              </label>
              <label className="sm:col-span-2">
                Message
                <textarea name="body" rows={6} maxLength={5000} required />
              </label>
              <label className="sm:col-span-2 hr-check">
                <input name="required" type="checkbox" />
                Require each recipient to confirm they’ve read this
              </label>
              <p className="sm:col-span-2 text-sm">
                The audience includes current employees with active HR accounts when you save. Later starters
                need a new announcement. Store notices are visible only while the employee belongs to that
                home store.
              </p>
              <label className="sm:col-span-2 hr-check">
                <input type="checkbox" required name="confirm" />
                I’ve checked the message, audience and publication time.
              </label>
              <button className="hr-button justify-center" name="action" value="publish">
                Publish or schedule
              </button>
            </form>
          </details>
        </>
      )}
      {actor.personId && (
        <section className="grid gap-4 scroll-mt-32" id="mine">
          <h2 className="text-xl font-semibold">My notices</h2>
          {!mine.length && <p>No announcements yet.</p>}
          {mine.map((n) => (
            <article key={n.id} id={'notice-' + n.id} className="hr-panel min-w-0 scroll-mt-32 space-y-3">
              <p className="text-sm text-slate-600">
                {n.store || 'All staff'} · {n.sender} · {stamp(n.publish_at)}
              </p>
              <h3 className="text-xl font-semibold break-words">{n.title}</h3>
              <p className="whitespace-pre-wrap break-words">{n.body}</p>
              {n.confirmed_at ? (
                <p className="text-sm font-semibold text-emerald-800">
                  {n.required ? 'Acknowledged' : 'Read'} · {stamp(n.confirmed_at)}
                </p>
              ) : (
                <form action={act} className="grid justify-items-start gap-3 border-t pt-4">
                  <input type="hidden" name="id" value={n.id} />
                  {n.required && (
                    <label>
                      <input name="ack" type="checkbox" required /> I confirm I have read this announcement.
                    </label>
                  )}
                  <button className="hr-button" name="action" value="read">
                    {n.required ? 'Confirm reading' : 'Mark as read'}
                  </button>
                </form>
              )}
            </article>
          ))}
        </section>
      )}
      {manage && (
        <section className="grid gap-3 scroll-mt-32" id="manage">
          <h2 className="text-xl font-semibold">Manage announcements</h2>
          {!notices.length && <p>No announcements to manage yet.</p>}
          {notices.map((n) => {
            const people: Recipient[] = n.recipients;
            const pending = people.filter((p) => p.active && !p.at);
            const done = people.filter((p) => p.at);
            const inactive = people.filter((p) => !p.active && !p.at);
            const status = n.withdrawn_at ? 'Withdrawn' : n.scheduled ? 'Scheduled' : 'Published';
            return (
              <details key={n.id} className="hr-panel min-w-0">
                <summary className="cursor-pointer break-words">
                  <strong>{n.title}</strong> · {n.store || 'All staff'}
                  <span className="block text-sm mt-2">
                    {status} · {stamp(n.withdrawn_at || n.publish_at)} · {n.sender}
                  </span>
                  <span className="block mt-2 text-sm font-semibold">
                    {n.required ? 'Acknowledgement required' : 'Informational'} ·{' '}
                    {n.scheduled || n.withdrawn_at
                      ? people.length + ' recipients'
                      : done.length + ' confirmed · ' + pending.length + ' outstanding'}
                  </span>
                </summary>
                <p className="whitespace-pre-wrap break-words py-4">{n.body}</p>
                {!n.withdrawn_at && pending.length > 0 && (
                  <h3 className="font-semibold">{n.scheduled ? 'Scheduled recipients' : 'Outstanding'}</h3>
                )}
                <ul className="divide-y text-sm">
                  {[...pending, ...done, ...inactive].map((p) => (
                    <li className="flex flex-wrap justify-between gap-2 py-2" key={p.person}>
                      <span>{p.name}</span>
                      <span>
                        {p.at
                          ? stamp(p.at)
                          : !p.active
                            ? 'Outside audience'
                            : n.withdrawn_at
                              ? 'No response'
                              : n.scheduled
                                ? 'Scheduled'
                                : 'Awaiting response'}
                      </span>
                    </li>
                  ))}
                </ul>
                {!n.withdrawn_at && (actor.isDirector || n.author === actor.id) && (
                  <form action={act} className="mt-4 grid gap-3 justify-items-start">
                    <input type="hidden" name="id" value={n.id} />
                    <label>
                      <input type="checkbox" required name="confirm" /> Remove this announcement from staff
                      view.
                    </label>
                    <button className="hr-link" name="action" value="withdraw">
                      {n.scheduled ? 'Cancel scheduled announcement' : 'Withdraw announcement'}
                    </button>
                  </form>
                )}
              </details>
            );
          })}
        </section>
      )}
    </StaffInputShell>
  );
}
