import Link from 'next/link';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { StaffInputShell } from '@/app/staff/shell';
import { getDevelopmentActor, formId, textField } from '@/lib/peopleDevelopmentDb';
import { dublinDate, daysUntil } from '@/lib/hrTypes';
import {
  assign,
  assignments,
  catalogue,
  certificates,
  createCourse,
  grade,
  sources,
  stopTraining,
  type Question,
} from '@/lib/hrAcademy';

const base = '/hr/academy';
async function act(data: FormData) {
  'use server';
  const ctx = await getDevelopmentActor();
  if (!ctx?.hr) redirect('/hr');
  const action = textField(data, 'action'),
    id = formId(textField(data, 'id'));
  let result = 'check';
  if (action === 'create' && (await createCourse(ctx, data))) result = 'created';
  if (action === 'assign') {
    const count = await assign(ctx.hr, data);
    result = 'assigned&count=' + count + '&requested=' + data.getAll('person').length;
  }
  if (action === 'quiz') {
    const attempt = await grade(ctx.hr, data);
    if (attempt) result = attempt.passed ? 'passed' : 'retry&id=' + id;
  }
  if (
    id &&
    ['cancel', 'archive'].includes(action) &&
    data.has('confirmed') &&
    (await stopTraining(ctx.hr, id, action === 'archive'))
  )
    result = 'stopped';
  revalidatePath('/hr', 'layout');
  redirect(base + '?result=' + result);
}
function Stop({ id, archive = false }: { id: number; archive?: boolean }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer">{archive ? 'Archive course' : 'End assignment'}</summary>
      <form action={act} className="grid gap-3 mt-2 justify-items-start">
        <input type="hidden" name="id" value={id} />
        <label>
          <input type="checkbox" required name="confirmed" />{' '}
          {archive ? 'End all assignments for this course' : 'Stop this assignment and its renewals'}. Keep
          previous certificates.
        </label>
        <button className="hr-link" name="action" value={archive ? 'archive' : 'cancel'}>
          Confirm
        </button>
      </form>
    </details>
  );
}
export default async function Academy({
  searchParams: q,
}: {
  searchParams: { result?: string; id?: string; count?: string; requested?: string };
}) {
  const ctx = await getDevelopmentActor();
  if (!ctx?.hr) redirect('/hr');
  const actor = ctx.hr;
  const [rows, { people, courses }, records, lessons] = await Promise.all([
    assignments(actor),
    catalogue(actor),
    certificates(actor),
    sources(ctx),
  ]);
  const assigned = new Set(rows.map((r) => r.course + ':' + r.person));
  const mine = rows.filter((r) => r.own);
  const team = rows.filter((r) => !r.own);
  const manager = actor.isDirector || actor.stores.length > 0;
  const messages: Record<string, string> = {
    check: 'Could not save. Check the latest assignment, lesson and quiz fields, then try again.',
    created: 'Course ready to assign.',
    assigned: `${formId(q.count) ?? 0} of ${formId(q.requested) ?? 0} selected staff newly assigned. Existing assignments and ineligible staff are skipped.`,
    passed: 'Passed. Your certificate is available below.',
    retry: 'Review the lesson and try again. Every answer must be correct.',
    stopped: 'Training reminders stopped. Previous certificates are available below.',
  };
  return (
    <StaffInputShell
      title="Training Academy"
      description="Complete your courses, check renewal dates and download internal training certificates."
    >
      {q.result && Object.hasOwn(messages, q.result) && (
        <p role="status" className="hr-panel">
          {messages[q.result]}
        </p>
      )}
      <nav className="flex flex-wrap gap-4">
        {actor.personId && (
          <a href="#mine" className="hr-link">
            My courses ({mine.filter((r) => r.pending).length} due)
          </a>
        )}
        {manager && (
          <>
            <a href="#team" className="hr-link">
              Team progress
            </a>
            <a href="#assign" className="hr-link">
              Assign training
            </a>
          </>
        )}
        <a href="#certificates" className="hr-link">
          Certificates
        </a>
      </nav>
      {actor.personId && (
        <section id="mine" className="grid gap-3 scroll-mt-32">
          <h2 className="text-xl font-semibold">My courses</h2>
          {!mine.length && <p>No courses assigned yet.</p>}
          {mine.map((r) => (
            <details
              key={r.id}
              id={'course-' + r.id}
              open={formId(q.id) === r.id}
              className="hr-panel scroll-mt-32 min-w-0"
            >
              <summary className="cursor-pointer font-semibold break-words">
                {r.title}
                <span className="block text-sm mt-2">
                  {r.completed ? 'Passed ' + r.completed : 'Due ' + r.due}
                  {r.expires && ' · ' + (daysUntil(r.expires) < 0 ? 'Expired ' : 'Renew by ') + r.expires}
                </span>
              </summary>
              <p className="my-4 whitespace-pre-wrap break-words">{r.lesson}</p>
              {r.url && (
                <a className="hr-link" href={r.url} target="_blank" rel="noopener noreferrer">
                  Open lesson resource ↗
                </a>
              )}
              {r.pending && (
                <form action={act} className="mt-4 grid gap-5">
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="version" value={r.version} />
                  <p>
                    Answer every question correctly to pass. You can retry.
                    {r.last_score != null &&
                      r.last_score < r.questions.length &&
                      ' Last score ' + r.last_score + '/' + r.questions.length + '.'}
                  </p>
                  {(r.questions as Question[]).map((question, i) => (
                    <fieldset className="min-w-0 border-t pt-2" key={i}>
                      <legend className="font-semibold break-words">
                        {i + 1}. {question.prompt}
                      </legend>
                      {question.options.map((o, j) => (
                        <label className="block py-3 break-words" key={j}>
                          <input type="radio" required name={'q' + i} value={j + 1} /> {o}
                        </label>
                      ))}
                    </fieldset>
                  ))}
                  <button className="hr-button justify-center" name="action" value="quiz">
                    Submit quiz
                  </button>
                </form>
              )}
            </details>
          ))}
        </section>
      )}
      {manager && (
        <section id="team" className="hr-panel scroll-mt-32">
          <h2 className="text-xl font-semibold">Team progress</h2>
          <p className="text-sm my-3">
            {team.filter((r) => r.pending).length} outstanding · {team.filter((r) => !r.pending).length}{' '}
            current
          </p>
          {team.map((r) => (
            <div className="border-t py-3 break-words" key={r.id}>
              <strong>
                {r.name} · {r.title}
              </strong>
              <p>
                {r.pending
                  ? (r.completed ? 'Renewal' : 'Assignment') +
                    (daysUntil(r.deadline) < 0 ? ' overdue · ' : ' due · ') +
                    r.deadline
                  : 'Passed ' + r.completed + (r.expires ? ' · Expires ' + r.expires : '')}
              </p>
              <Stop id={r.id} />
            </div>
          ))}
        </section>
      )}
      {manager && (
        <section id="assign" className="grid gap-3 scroll-mt-32">
          <h2 className="text-xl font-semibold">Assign training</h2>
          {actor.isDirector && (
            <details className="hr-panel">
              <summary className="cursor-pointer font-semibold">Create a course</summary>
              <p className="my-3">
                Choose a lesson or{' '}
                <Link href="/staff/handbook?kind=Training" className="hr-link">
                  publish a Training resource in the Knowledge Hub
                </Link>
                . Courses keep the selected lesson revision and audience. Archive old courses when replacing
                them.
              </p>
              <form className="hr-form" action={act}>
                <label>
                  Lesson
                  <select name="source" required defaultValue="">
                    <option disabled value="">
                      Choose a lesson
                    </option>
                    {lessons.map((l) => (
                      <option disabled={courses.some((c) => c.source === l.key)} key={l.key} value={l.key}>
                        {l.title} · {l.store || 'All stores'}
                        {l.revision ? ' · v' + l.revision : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Renewal interval
                  <select name="months" required defaultValue="">
                    <option disabled value="">
                      Choose interval
                    </option>
                    {[0, 3, 6, 12, 24, 36].map((m) => (
                      <option key={m} value={m}>
                        {m ? m + ' months' : 'No expiry'}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="sm:col-span-2">
                  Add one to five questions with three distinct options each. Renewals appear in the inbox 30
                  days before expiry.
                </p>
                {[0, 1, 2, 3, 4].map((i) => (
                  <details key={i} open={!i} className="sm:col-span-2">
                    <summary className="cursor-pointer font-semibold">
                      Question {i + 1}
                      {i ? ' (optional)' : ''}
                    </summary>
                    <div className="grid gap-2 mt-3">
                      <label>
                        Question
                        <input required={!i} name={'prompt' + i} maxLength={400} />
                      </label>
                      {[0, 1, 2].map((j) => (
                        <label key={j}>
                          Option {j + 1}
                          <input required={!i} name={'choice' + i + '-' + j} maxLength={200} />
                        </label>
                      ))}
                      <label>
                        Correct option
                        <select name={'answer' + i} required={!i} defaultValue="">
                          <option value="">Select</option>
                          {[1, 2, 3].map((n) => (
                            <option key={n}>{n}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </details>
                ))}
                <button name="action" value="create" className="hr-button justify-center">
                  Create course
                </button>
              </form>
            </details>
          )}
          {!courses.length && <p>No courses available yet.</p>}
          {courses.map((c) => (
            <details key={c.id} className="hr-panel min-w-0">
              <summary className="cursor-pointer font-semibold break-words">
                {c.title} · {c.store || 'All stores'} · #{c.id}
              </summary>
              <p className="my-3">{c.months ? 'Renew every ' + c.months + ' months' : 'No expiry'}</p>
              <form action={act} className="grid gap-3">
                <input type="hidden" name="course" value={c.id} />
                <label>
                  Due date{' '}
                  <input
                    className="border p-2 rounded-lg"
                    type="date"
                    name="due"
                    required
                    min={dublinDate()}
                  />
                </label>
                <fieldset className="max-h-64 overflow-auto">
                  <legend className="font-semibold">
                    Eligible employees · existing assignments are ticked
                  </legend>
                  {people
                    .filter((p) => !c.store_id || p.store_id === c.store_id)
                    .map((p) => (
                      <label key={p.id + ':' + assigned.has(c.id + ':' + p.id)} className="block py-2">
                        <input
                          type="checkbox"
                          name="person"
                          value={p.id}
                          defaultChecked={assigned.has(c.id + ':' + p.id)}
                          disabled={assigned.has(c.id + ':' + p.id)}
                        />{' '}
                        {p.name} · {p.store || 'Field based'}
                      </label>
                    ))}
                </fieldset>
                <button className="hr-button justify-center" name="action" value="assign">
                  Assign to selected staff
                </button>
              </form>
              {actor.isDirector && <Stop id={c.id} archive />}
            </details>
          ))}
        </section>
      )}
      <section className="hr-panel grid gap-3 scroll-mt-32" id="certificates">
        <h2 className="text-xl font-semibold">Certificates</h2>
        {!records.length && <p>No certificates yet.</p>}
        {records.map((c) => (
          <a key={c.id} className="hr-link break-words py-2" href={base + '/certificate?id=' + c.id}>
            {c.learner} · {c.title} · {c.completed} · PDF #{c.id}
          </a>
        ))}
      </section>
    </StaffInputShell>
  );
}
