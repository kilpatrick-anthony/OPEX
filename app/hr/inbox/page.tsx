import { taskCounts } from '@/lib/storeTasks';
import { assignments } from '@/lib/hrAcademy';
import { personalNotices } from '@/lib/hrAnnouncements';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getHrActor } from '@/lib/hrAccess';
import { StaffInputShell } from '@/app/staff/shell';
import { inbox, question, topics, writeQuestion, markRead } from '@/lib/hrInbox';
import { formId, isDate } from '@/lib/peopleDevelopmentDb';

const base = '/hr/inbox';
async function save(data: FormData) {
  'use server';
  const actor = await getHrActor();
  if (!actor) redirect('/hr');
  if (data.has('event')) {
    await markRead(actor, String(data.get('event')));
    revalidatePath('/hr', 'layout');
    redirect(base);
  }
  const result = await writeQuestion(actor, data);
  revalidatePath('/hr', 'layout');
  redirect(result ? base + '?id=' + result.id + '&result=' + result.result : base + '?result=check');
}
const feedback: Record<string, string> = {
  check: 'Check the week, topic and message and try again.',
  existing: 'There is already a query for this topic and week. Your new message was not sent. Add it below.',
  stale: 'Someone replied first. Read the latest message before resending your reply.',
  saved: 'Message saved.',
};
function messageField() {
  return (
    <label>
      Message
      <textarea
        name="body"
        required
        rows={4}
        maxLength={2000}
        className="block rounded-xl border p-3 w-full"
        placeholder="Include the relevant dates and hours. Leave out bank details and medical information."
      />
    </label>
  );
}
export default async function Inbox({
  searchParams: q,
}: {
  searchParams: { id?: string; result?: string; date?: string };
}) {
  const actor = await getHrActor();
  if (!actor) redirect('/hr');
  const id = formId(q.id);
  const message = q.result && Object.hasOwn(feedback, q.result) && (
    <p className="hr-panel" role="status">
      {feedback[q.result]}
    </p>
  );
  if (q.id) {
    const thread = id && (await question(actor, id));
    if (!thread) redirect(base);
    const own = thread.person_id === actor.personId;
    return (
      <StaffInputShell
        title={thread.topic + ' · Week of ' + thread.week_start}
        customTitle
        description={thread.name + ' · Query #' + id + ' · ' + thread.state}
      >
        <Link className="hr-link" href={base}>
          ← Inbox
        </Link>
        {message}
        <section className="hr-panel grid gap-4">
          {thread.messages.map((m, i) => (
            <div key={i} className="border-b pb-3">
              <strong>
                {m.name}
                {m.payroll ? ' · Payroll' : ''}
                {m.resolved ? ' · Resolved' : ''}
              </strong>
              <p className="text-sm text-slate-500">
                {new Date(m.at).toLocaleString('en-IE', { timeZone: 'Europe/Dublin' })}
              </p>
              <p className="mt-2 whitespace-pre-wrap break-words">{m.body}</p>
            </div>
          ))}
        </section>
        <form action={save} className="hr-panel grid gap-3">
          <input type="hidden" name="id" value={thread.id} />
          <input type="hidden" name="version" value={thread.messages.length} />
          {messageField()}
          <div className="flex flex-wrap gap-4">
            <button className="hr-button" name="action" value="reply">
              {own && thread.state === 'resolved' ? 'Reopen and reply' : 'Reply'}
            </button>
            {!own && thread.state !== 'resolved' && (
              <button className="hr-link" name="action" value="resolve">
                Reply and resolve
              </button>
            )}
          </div>
        </form>
      </StaffInputShell>
    );
  }
  const [{ runs, roster, threads, updates, reviews }, notices, training, tasks] = await Promise.all([
    inbox(actor),
    personalNotices(actor, true),
    assignments(actor, true),
    taskCounts(actor),
  ]);
  const unread = updates.length + notices.length;
  const management = actor.isDirector || actor.stores.length > 0;
  const link = (t: (typeof threads)[number]) => (
    <Link className="hr-link py-2" key={t.id} href={base + '?id=' + t.id}>
      {t.own ? 'My query' : t.name} · {t.topic} · {t.week_start} · {t.state} →
    </Link>
  );
  return (
    <StaffInputShell
      title="Inbox"
      description={
        management ? reviews + ' awaiting review · ' + unread + ' unread updates' : unread + ' unread updates'
      }
    >
      {message}
      {tasks.total > 0 && (
        <Link href="/hr/tasks" className="hr-panel flex flex-wrap justify-between gap-2 font-semibold">
          <span>Store tasks →</span>
          <span>
            {tasks.total} open ·{' '}
            <span className={tasks.late ? 'text-red-700' : ''}>{tasks.late} overdue</span>
          </span>
        </Link>
      )}
      {training.length > 0 && (
        <section id="training" className="hr-panel grid gap-3 scroll-mt-32">
          <h2 className="text-xl font-semibold">Training reminders</h2>
          {training
            .filter((r) => r.own)
            .map((r) => (
              <Link className="hr-link py-2" key={r.id} href={'/hr/academy?id=' + r.id + '#course-' + r.id}>
                {r.title} · {r.completed ? 'Renew by' : 'Due'} {r.deadline} →
              </Link>
            ))}
          {training.some((r) => !r.own) && (
            <Link className="hr-link py-2" href="/hr/academy#team">
              Review team assignments and renewals ({training.filter((r) => !r.own).length}) →
            </Link>
          )}
        </section>
      )}
      {notices.length > 0 && (
        <section className="hr-panel grid gap-3">
          <h2 className="text-xl font-semibold">Staff announcements</h2>
          {notices.map((n) => (
            <Link className="hr-link py-2 break-words" key={n.id} href={'/hr/announcements#notice-' + n.id}>
              {n.required ? 'Acknowledgement required · ' : ''}
              {n.title} →
            </Link>
          ))}
        </section>
      )}
      {management && (
        <section className="hr-panel grid gap-3">
          <h2 className="text-xl font-semibold">Awaiting review</h2>
          {!reviews && <p>No pending reviews.</p>}
          {runs.map((r) => (
            <Link className="hr-link py-2" key={r.id} href={'/hr/payroll/history?id=' + r.id}>
              Payroll #{r.id} · {r.company} · {r.week_start} →
            </Link>
          ))}
          {threads.filter((t) => t.waiting).map(link)}
          {roster.map((r) => (
            <Link
              key={r.id + r.label + r.week}
              className="hr-link py-2"
              href={`/hr/roster?store=${r.id}&date=${r.week}`}
            >
              {r.label} ({r.total}) · {r.name} · Week of {r.week} →
            </Link>
          ))}
        </section>
      )}
      <section className="hr-panel grid gap-3">
        <h2 className="text-xl font-semibold">Payroll updates</h2>
        {!updates.length && <p>You’re up to date.</p>}
        {updates.map((u) => (
          <form
            action={save}
            key={u.event}
            className="flex flex-wrap justify-between items-center gap-2 border-b py-2"
          >
            <Link className="hr-link" href={u.href}>
              {u.label} · Week of {u.week} →
            </Link>
            <button className="text-sm font-semibold py-3" name="event" value={u.event}>
              Mark as read
            </button>
          </form>
        ))}
      </section>
      {(actor.personId || actor.isDirector) && (
        <section className="hr-panel grid gap-3">
          <h2 className="text-xl font-semibold">Pay queries</h2>
          {actor.personId && (
            <details id="ask" open={Boolean(q.date) || q.result === 'check'}>
              <summary className="hr-link cursor-pointer py-2">Ask payroll a question</summary>
              <form action={save} className="grid gap-4 py-3">
                <p>Visible to you, directors and super admins. Choose any date in the pay week.</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label>
                    Pay week
                    <input
                      type="date"
                      name="date"
                      defaultValue={q.date && isDate(q.date) ? q.date : ''}
                      required
                      className="block border p-2 rounded-lg w-full"
                    />
                  </label>
                  <label>
                    Topic
                    <select name="topic" className="block border p-2 rounded-lg w-full">
                      {topics.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {messageField()}
                <button className="hr-button" name="action" value="ask">
                  Send to payroll
                </button>
              </form>
            </details>
          )}
          {threads.filter((t) => !t.waiting).map(link)}
        </section>
      )}
    </StaffInputShell>
  );
}
