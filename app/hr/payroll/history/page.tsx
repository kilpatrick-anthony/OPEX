import Link from 'next/link';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { StaffInputShell } from '@/app/staff/shell';
import { getHrActor } from '@/lib/hrAccess';
import { formId } from '@/lib/peopleDevelopmentDb';
import { money } from '@/lib/payWeek';
import { history, publishSlip, withdrawSlip, reviewRun, runDetails } from '@/lib/payRuns';

const messages: Record<string, string> = {
  submit: 'Submission failed. Check for overlapping runs below and refresh the draft.',
  check: 'The run changed or the action is unavailable. Check its current status.',
  reason: 'Enter a reason for the correction.',
  second: 'Another director or super admin must approve this run.',
  stale: 'The source figures changed. Return this run and submit a fresh draft.',
  ledger:
    'Check the run status and holiday ledger. Each deduction needs a verified balance, enough hours, a date after the latest balance cutoff and no manual deduction on the same day.',
  approved: 'Approved. Annual leave has been reconciled.',
  returned: 'Returned for correction. The draft can be edited again.',
  reversed: 'Reversed. Leave was restored and payslips for this run are hidden.',
  posted: 'Payslip available to the employee.',
  withdrawn: 'Payslip withdrawn.',
  file: 'Check the recipient and file. Use one PDF up to 2 MB per employee. Withdraw the existing file before replacing it.',
};
const base = '/hr/payroll/history';
async function act(data: FormData) {
  'use server';
  const actor = await getHrActor();
  if (!actor?.isDirector) redirect('/hr');
  const num = (key: string) => formId(String(data.get(key) ?? ''));
  const id = num('run');
  if (!id || !data.has('confirmed')) redirect(base + '?result=check');
  const action = String(data.get('action'));
  let result: string;
  if (action === 'post') {
    const person = num('person'),
      file = data.get('pdf');
    result =
      person && file && typeof file !== 'string' && (await publishSlip(actor, id, person, file))
        ? 'posted'
        : 'file';
  } else if (action === 'withdraw') {
    const slip = num('slip');
    result = slip && (await withdrawSlip(actor, id, slip)) ? 'withdrawn' : 'file';
  } else result = await reviewRun(actor, id, action, String(data.get('reason') ?? '').trim());
  revalidatePath('/hr', 'layout');
  redirect(base + '?id=' + id + '&result=' + result);
}
function stamp(value: string) {
  return new Date(value).toLocaleString('en-IE', {
    timeZone: 'Europe/Dublin',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}
export default async function History({
  searchParams: q,
}: {
  searchParams: { id?: string; result?: string };
}) {
  const actor = await getHrActor();
  if (!actor?.isDirector) redirect('/hr');
  const id = formId(q.id ?? '');
  const run = id ? await runDetails(actor, id) : null;
  const rows = run?.report.rows ?? [];
  const approved = run?.status === 'approved';
  const field = <input type="hidden" name="run" value={id ?? ''} />;
  return (
    <StaffInputShell
      title="Approvals & pay history"
      description="Review weekly payroll, download approved figures and manage individual payslips."
    >
      <div className="flex flex-wrap gap-4">
        <Link className="hr-link" href="/hr/payroll">
          Weekly payroll
        </Link>
        {id && (
          <Link className="hr-link" href={base}>
            All runs
          </Link>
        )}
      </div>
      {q.result && Object.hasOwn(messages, q.result) && (
        <p role="status" className="hr-panel">
          {messages[q.result]}
        </p>
      )}
      {!run ? (
        <section className="hr-panel grid gap-3">
          {id && <p>Run unavailable.</p>}
          {(await history(actor)).map((r) => (
            <Link
              className="border-b py-3 flex flex-wrap justify-between gap-2"
              key={r.id}
              href={base + '?id=' + r.id}
            >
              <span>
                <strong>
                  #{r.id} · {r.week_start}
                </strong>{' '}
                · {r.company}
                <br />
                {r.locations.map((s: { name: string }) => s.name).join(' · ')}
              </span>
              <span className="capitalize">
                {r.status} · {money(Number(r.gross))} gross →
              </span>
            </Link>
          ))}
          <Link className="hr-link" href="/hr/payroll">
            Prepare a week
          </Link>
        </section>
      ) : (
        <>
          <section className="hr-panel grid gap-2">
            <h2 className="text-xl font-semibold">
              #{id} · {run.company} · {run.status}
            </h2>
            <p>
              {run.report.weekStart} – {run.report.weekEnd} ·{' '}
              {run.report.locations.map((s) => s.name).join(' · ')}
            </p>
            <strong>
              {rows.length} employees · {money(rows.reduce((a, r) => a + r.gross, 0))} gross ·{' '}
              {money(rows.reduce((a, r) => a + r.expenses, 0))} expenses
            </strong>
            <p>
              Submitted by {run.submitter} · {stamp(run.submitted_at)}
            </p>
            {run.reviewed_at && (
              <p>
                {run.status === 'returned' ? 'Returned' : 'Approved'} by {run.reviewer} ·{' '}
                {stamp(run.reviewed_at)}
              </p>
            )}
            {run.reversed_at && (
              <p>
                Reversed by {run.reverser} · {stamp(run.reversed_at)}
              </p>
            )}
            {run.reason && <p className="break-words">Reason · {run.reason}</p>}
            {approved && (
              <div className="flex gap-4">
                {['pdf', 'csv'].map((format) => (
                  <a
                    key={format}
                    className="hr-link"
                    href={'/hr/payroll/export?run=' + id + '&format=' + format}
                  >
                    Approved {format.toUpperCase()}
                  </a>
                ))}
              </div>
            )}
            {(run.status === 'returned' || run.status === 'reversed') && (
              <Link
                className="hr-link"
                href={
                  '/hr/payroll?date=' +
                  run.report.weekStart +
                  '&stores=' +
                  run.report.locations.map((s) => s.id).join(',')
                }
              >
                Open current draft
              </Link>
            )}
          </section>
          {run.report.expenses.length > 0 && (
            <section className="hr-panel">
              <strong>Unmatched expenses excluded</strong>
              {run.report.expenses.map((e) => (
                <p key={e.id}>
                  #{e.id} · {e.name} · {e.day} · {money(Math.round(e.amount * 100))}
                </p>
              ))}
            </section>
          )}
          <section className="hr-panel">
            {rows.map((r) => {
              const slip = run.slips?.[r.id];
              return (
                <details className="py-3 border-b" key={r.id}>
                  <summary className="cursor-pointer">
                    <strong>{r.name}</strong> · {r.store} · {money(r.gross)} gross · {r.leaveUnits / 100}h
                    leave {approved && (slip ? '· PDF published' : '· No PDF')}
                  </summary>
                  <p>
                    {r.minutes} worked minutes · {money(r.expenses)} expenses
                  </p>
                  {r.notes.map((note, i) => (
                    <p className="text-sm break-words" key={i}>
                      {note}
                    </p>
                  ))}
                  {approved && (
                    <form action={act} className="grid gap-3 my-3">
                      {field}
                      {slip ? (
                        <>
                          <a className="hr-link" href={'/hr/payslips/file?id=' + slip}>
                            Download payslip
                          </a>
                          <input type="hidden" name="slip" value={slip} />
                        </>
                      ) : (
                        <>
                          <input type="hidden" name="person" value={r.id} />
                          <label>
                            Individual payslip (PDF up to 2 MB)
                            <input
                              className="block w-full"
                              type="file"
                              name="pdf"
                              accept="application/pdf"
                              required
                            />
                          </label>
                        </>
                      )}
                      <label>
                        <input type="checkbox" required name="confirmed" />{' '}
                        {slip
                          ? 'Withdraw this payslip for '
                          : 'I checked this PDF contains only the payslip for '}
                        {r.name} (#{r.id})
                      </label>
                      <button className="hr-link text-left" name="action" value={slip ? 'withdraw' : 'post'}>
                        {slip ? 'Withdraw payslip' : 'Publish to employee'}
                      </button>
                    </form>
                  )}
                </details>
              );
            })}
          </section>
          {run.status === 'pending' &&
            (actor.id === run.submitted_by ? (
              <p>{messages.second}</p>
            ) : (
              <form className="hr-panel grid gap-3" action={act}>
                {field}
                <label>
                  <input type="checkbox" required name="confirmed" /> I checked the employees, gross pay and
                  expenses. Deduct the annual leave shown above from available balances.
                </label>
                <button name="action" value="approve" className="hr-button">
                  Approve run
                </button>
              </form>
            ))}
          {(approved || run.status === 'pending') && (
            <details className="hr-panel">
              <summary className="cursor-pointer">
                {approved ? 'Reverse approval' : 'Return for correction'}
              </summary>
              <form action={act} className="grid gap-3 mt-4">
                {field}
                <label>
                  Reason
                  <input className="border rounded p-2 w-full" name="reason" maxLength={500} required />
                </label>
                <label>
                  <input type="checkbox" name="confirmed" required />{' '}
                  {approved
                    ? 'Restore leave hours and hide this run’s payslips. Any bank payments must be handled separately.'
                    : 'Return this week to draft.'}
                </label>
                <button name="action" className="hr-link" value={approved ? 'reverse' : 'return'}>
                  {approved ? 'Reverse run' : 'Return run'}
                </button>
              </form>
            </details>
          )}
        </>
      )}
    </StaffInputShell>
  );
}
