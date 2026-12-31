import { randomUUID } from 'node:crypto';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { StaffInputShell } from '@/app/staff/shell';
import { getHrActor } from '@/lib/hrAccess';
import { formId, textField } from '@/lib/peopleDevelopmentDb';
import { dublinDate } from '@/lib/hrTypes';
import { createTask, finishTask, stopTask, taskBoard } from '@/lib/storeTasks';
import { Completion } from './evidence';

async function save(data: FormData) {
  'use server';
  const actor = await getHrActor();
  if (!actor) redirect('/hr');
  const id = formId(textField(data, 'id')),
    action = textField(data, 'action');
  let result = 'check';
  if (action === 'create' && (await createTask(actor, data))) result = 'created';
  if (id && action === 'stop' && (await stopTask(actor, id))) result = 'stopped';
  if (id && action === 'finish' && (await finishTask(actor, id, data))) result = 'done';
  revalidatePath('/hr', 'layout');
  redirect('/hr/tasks?result=' + result);
}

export default async function Tasks({ searchParams }: { searchParams: { result?: string } }) {
  const actor = await getHrActor();
  if (!actor || (!actor.personId && !actor.isDirector)) redirect('/hr');
  const { open, history, stores, people, schedules } = await taskBoard(actor);
  const today = dublinDate();
  const messages: Record<string, string> = {
    check:
      'Could not save. Check the dates, checklist and photo, or refresh to see if the task is still open.',
    created: 'Task scheduled.',
    done: 'Completion recorded.',
    stopped: 'Schedule stopped. Completed records are saved.',
  };
  const message = messages[searchParams.result ?? ''];
  return (
    <StaffInputShell title="Store tasks" description="Opening, closing and team checklists · Dublin time">
      {typeof message === 'string' && (
        <p role="status" className="hr-panel">
          {message}
        </p>
      )}
      {stores.length > 0 && (
        <details className="hr-panel">
          <summary className="font-semibold cursor-pointer">Create a checklist or task</summary>
          {stores.map((store) => (
            <details key={store.id} className="mt-4 border-t pt-3">
              <summary className="cursor-pointer font-medium">{store.name}</summary>
              <form action={save} className="hr-form mt-4">
                <input type="hidden" name="store" value={store.id} />
                <input type="hidden" name="key" value={randomUUID()} />
                <label>
                  Type
                  <select name="kind">
                    <option>Opening</option>
                    <option>Closing</option>
                    <option>Task</option>
                  </select>
                </label>
                <label>
                  Title
                  <input name="title" required maxLength={120} placeholder="e.g. Prepare the counter" />
                </label>
                <label>
                  Assign to
                  <select name="person">
                    <option value="">Anyone on this team</option>
                    {people
                      .filter((p) => p.store === store.id)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Checklist · one step per line, up to 30 (optional for Task)
                  <textarea name="steps" rows={4} maxLength={7230} />
                </label>
                <label>
                  First date
                  <input type="date" name="starts" defaultValue={today} min={today} required />
                </label>
                <label>
                  Due by
                  <input type="time" name="due" required />
                </label>
                <label>
                  Repeat
                  <select name="repeat" defaultValue="1">
                    <option value="0">Once</option>
                    <option value="1">Daily</option>
                    <option value="7">Weekly on the same weekday</option>
                  </select>
                </label>
                <label>
                  Last date for repeats (optional)
                  <input type="date" name="ends" min={today} />
                </label>
                <label>
                  <input type="checkbox" name="photoRequired" /> Require photo evidence
                </label>
                <button name="action" value="create" className="hr-button justify-center">
                  Schedule task
                </button>
              </form>
            </details>
          ))}
        </details>
      )}
      <section className="hr-panel grid gap-3">
        <h2 className="text-xl font-semibold">
          {open.length} open · {open.filter((o) => o.late).length} overdue
        </h2>
        {!open.length && <p>No open tasks through today.</p>}
        {open.map((o) => (
          <details key={o.id + '-' + o.day} className="border rounded-xl p-3 min-w-0 break-words">
            <summary className="cursor-pointer">
              <strong>{o.title}</strong> · {o.kind}
              <span className="block text-sm mt-1">
                {o.store} · {o.name || 'Shared'} ·{' '}
                <span className={o.late ? 'text-red-700 font-semibold' : ''}>
                  {o.late ? 'Overdue' : 'Due'} {o.day === today ? 'today' : o.day} at {o.due}
                </span>
                {o.photo_required ? ' · Photo required' : ''}
              </span>
            </summary>
            {o.mine ? (
              <Completion required={o.photo_required} submit={save}>
                <input type="hidden" name="action" value="finish" />
                <input type="hidden" name="id" value={o.id} />
                <input type="hidden" name="day" value={o.day} />
                {(o.steps as string[]).map((step, i) => (
                  <label className="flex items-start gap-3 py-1" key={i}>
                    <input className="mt-1 h-5 w-5 shrink-0" type="checkbox" required name="step" value={i} />
                    {step}
                  </label>
                ))}
              </Completion>
            ) : (
              <>
                <p className="mt-3">For {o.name} to complete</p>
                <ol className="list-decimal pl-5">
                  {(o.steps as string[]).map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              </>
            )}
          </details>
        ))}
      </section>
      {schedules.length > 0 && (
        <details className="hr-panel">
          <summary className="font-semibold cursor-pointer">Manage schedules ({schedules.length})</summary>
          {schedules.map((s) => (
            <form key={s.id} action={save} className="border-t py-3 mt-2">
              <input type="hidden" name="id" value={s.id} />
              <strong>{s.title}</strong> · {s.store} · {s.name || 'Shared'}
              <p>
                {s.repeat_days === 7 ? 'Weekly' : s.repeat_days ? 'Daily' : 'Once'} at {s.due} · {s.starts}
                {s.repeat_days > 0 && s.ends ? ' to ' + s.ends : ''}
              </p>
              <details>
                <summary className="cursor-pointer hr-link">Stop schedule</summary>
                <p>This closes all outstanding dates and cancels future repeats. History is kept.</p>
                <button name="action" value="stop" className="hr-button">
                  Confirm stop
                </button>
              </details>
            </form>
          ))}
        </details>
      )}
      <details className="hr-panel">
        <summary className="font-semibold cursor-pointer">Recent completions (latest 100)</summary>
        {!history.length && <p>No completions yet.</p>}
        {history.map((h) => (
          <details key={h.id} className="border-t py-3 mt-2 break-words">
            <summary className="cursor-pointer">
              {h.title} · {h.store} · {h.name} · {h.completed}
            </summary>
            <p>
              Due {h.day} at {h.due}
            </p>
            {(h.steps as string[]).map((s, i) => (
              <p key={i}>✓ {s}</p>
            ))}
            <p>{h.note}</p>
            {h.proof && (
              <a target="_blank" rel="noopener" className="hr-link" href={'/hr/tasks/photo?id=' + h.id}>
                View photo ↗
              </a>
            )}
          </details>
        ))}
      </details>
    </StaffInputShell>
  );
}
