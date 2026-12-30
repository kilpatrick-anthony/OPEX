import Link from 'next/link';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getHrActor } from '@/lib/hrAccess';
import { StaffInputShell } from '@/app/staff/shell';
import { rosterDatabase } from '@/lib/hrRosterDb';
import { dublinDate } from '@/lib/hrTypes';
import { offset } from '@/lib/rosterPlanning';
import { labels, money, period, prepare, saveItem } from '@/lib/payWeek';

import { submitRun } from '@/lib/payRuns';

async function submit(data: FormData) {
  'use server';
  const actor = await getHrActor();
  if (!actor?.isDirector) redirect('/hr');
  const range = period(String(data.get('date')), String(data.get('stores')));
  const id = range && data.has('checked') && (await submitRun(actor, range, String(data.get('revision'))));
  redirect('/hr/payroll/history?' + (id ? 'id=' + id : 'result=submit'));
}

async function save(data: FormData) {
  'use server';
  const actor = await getHrActor();
  if (!actor?.isDirector) redirect('/hr');
  const range = period(String(data.get('date')), String(data.get('stores')));
  if (!range) redirect('/hr/payroll');
  const saved = await saveItem(actor, range, data);
  revalidatePath('/hr/payroll');
  redirect(
    `/hr/payroll?date=${range.weekStart}&stores=${range.stores.join(',')}&result=${saved ? 'saved' : 'check'}`,
  );
}

export default async function Payroll({
  searchParams: q,
}: {
  searchParams: { date?: string; stores?: string | string[]; result?: string };
}) {
  const actor = await getHrActor();
  if (!actor?.isDirector) redirect('/hr');
  const sql = await rosterDatabase();
  const options = await sql`SELECT id,name FROM stores WHERE isactive ORDER BY name`;
  const date = q.date || offset(dublinDate(), -7);
  const range = period(date, String(q.stores ?? ''));
  const report = range ? await prepare(actor, range) : null;
  const fields = (
    <>
      <input type="hidden" name="date" value={range?.weekStart} />
      <input type="hidden" name="stores" value={range?.stores.join(',')} />
    </>
  );
  const gross = report?.rows.reduce((total, row) => total + row.gross, 0) ?? 0;
  const expenses = report?.rows.reduce((total, row) => total + row.expenses, 0) ?? 0;
  return (
    <StaffInputShell
      title="Weekly payroll"
      description="Select the stores paid together by one employer. Each week runs Monday to Sunday."
    >
      <div className="flex gap-4 flex-wrap">
        <Link className="hr-link" href="/hr/inbox">
          Inbox &amp; pay queries →
        </Link>
        <Link className="hr-link" href="/hr/payroll/history">
          Approvals &amp; pay history →
        </Link>
      </div>
      <form className="hr-panel grid gap-4">
        <label className="font-semibold">
          Week containing{' '}
          <input type="date" className="border rounded-lg p-2" required name="date" defaultValue={date} />
        </label>
        <fieldset className="grid gap-3 sm:grid-cols-3">
          <legend className="font-semibold mb-2">Stores</legend>
          {options.map((s) => (
            <label key={s.id}>
              <input
                type="checkbox"
                name="stores"
                value={s.id}
                defaultChecked={range?.stores.includes(s.id)}
              />{' '}
              {s.name}
            </label>
          ))}
        </fieldset>
        <button className="hr-button justify-center">Prepare week</button>
      </form>
      {q.stores && !report && <p role="alert">Select active stores and a valid date.</p>}
      {report && range && (
        <>
          {q.result && (
            <p role="status" className="hr-panel">
              {q.result === 'saved'
                ? 'Payroll draft updated.'
                : 'Check for a pending or approved run in pay history. Check the selected store, employee, date and amounts. Use a unique reference. Only one public holiday amount can be recorded per employee per date.'}
            </p>
          )}
          <section className="hr-panel">
            <h2 className="text-xl font-semibold">
              {report.weekStart} – {report.weekEnd}
            </h2>
            <p className="text-sm">{report.locations.map((s) => s.name).join(' · ')}</p>
            <div className="my-4 grid sm:grid-cols-3 gap-3">
              {[
                ['Employees', report.rows.length],
                ['Gross so far', money(gross)],
                ['Reimbursements', money(expenses)],
              ].map(([label, value]) => (
                <div key={label} className="bg-slate-50 p-3 rounded-xl">
                  <p className="text-sm">{label}</p>
                  <strong className="text-xl">{value}</strong>
                </div>
              ))}
            </div>
            <p className="text-sm">
              Approved shifts follow the work store. Sick pay and zero-hour staff follow the home store. Check
              transfers and leavers before export.
            </p>
            <div className="flex flex-wrap gap-4 mt-3">
              {report.locations.map((s) => (
                <Link
                  className="hr-link"
                  key={s.id}
                  href={`/hr/roster?store=${s.id}&date=${range.weekStart}`}
                >
                  {s.name} roster
                </Link>
              ))}
              <Link className="hr-link" href={`/hr/attendance?date=${range.weekStart}`}>
                Attendance
              </Link>
            </div>
          </section>
          <details className="hr-panel">
            <summary className="font-semibold cursor-pointer">
              Add holiday pay, extra pay or an expense
            </summary>
            <form action={save} className="hr-form">
              {fields}
              <label>
                Employee
                <select name="person" required defaultValue="">
                  <option disabled value="">
                    Select employee
                  </option>
                  {report.rows.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} · #{r.id}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Store
                <select name="store" required defaultValue={range.stores.length === 1 ? range.stores[0] : ''}>
                  <option value="" disabled>
                    Choose store
                  </option>
                  {report.locations.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Pay date within week
                <input type="date" required min={range.weekStart} max={range.weekEnd} name="day" />
              </label>
              <label>
                Payment
                <select name="kind" required defaultValue="">
                  <option value="" disabled>
                    Choose payment
                  </option>
                  {Object.entries(labels).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="text-sm sm:col-span-2 space-y-2">
                <p>
                  For public holidays, confirm eligibility and a cash benefit first. Exclude overtime. For a
                  normal day enter normal daily pay. For a day off enter normal weekly pay and the daily cap.
                  The calculator takes one fifth, up to that cap.
                </p>
                <p>
                  For variable pay enter total qualifying earnings for the applicable 13 weeks. For a daily
                  average include days worked. For a weekly average enter the daily cap. Check gaps, special
                  arrangements and recent leavers individually.{' '}
                  <a
                    className="hr-link"
                    href="https://www.workplacerelations.ie/en/what_you_should_know/public-holidays/"
                  >
                    WRC guidance
                  </a>
                </p>
                <p>
                  For annual leave enter the hourly rate and confirmed hours for that date. Approval deducts
                  these hours automatically. Check the ledger for earlier manual entries. For other payments
                  enter the full amount.
                </p>
              </div>
              <label>
                Amount or pay basis (€)
                <input name="base" required type="number" step="0.01" min="0.01" />
              </label>
              <label>
                Days for average or leave hours
                <input name="units" type="number" step="0.01" min="0.01" />
              </label>
              <label>
                Normal daily cap for day off (€)
                <input name="cap" type="number" step="0.01" min="0.01" />
              </label>
              <label>
                Accountant reference
                <input name="reference" required maxLength={100} />
              </label>
              <label className="hr-check">
                <input type="checkbox" required name="confirmed" />
                Pay basis, balance and entitlement verified
              </label>
              <button className="hr-button">Add to draft</button>
            </form>
          </details>
          {!!report.expenses.length && (
            <details className="hr-panel">
              <summary className="cursor-pointer font-semibold">
                Approved expenses to match · {report.expenses.length}
              </summary>
              <p className="text-sm">
                Reimbursable OPEX requests created this week. Confirm the recipient and check for previous
                repayment.
              </p>
              {report.expenses.map((x) => (
                <form key={x.id} className="hr-form" action={save}>
                  {fields}
                  <p>
                    #{x.id} · {x.store} · {x.name} · {money(Math.round(x.amount * 100))}
                  </p>
                  <input type="hidden" name="store" value={x.storeid} />
                  <input type="hidden" name="request" value={x.id} />
                  <input type="hidden" name="day" value={x.day} />
                  <input type="hidden" name="kind" value="expense" />
                  <input type="hidden" name="base" value={Number(x.amount).toFixed(2)} />
                  <input type="hidden" name="reference" value={`OPEX #${x.id}`} />
                  <label>
                    Reimburse
                    <select name="person" defaultValue="" required>
                      <option disabled value="">
                        Choose employee
                      </option>
                      {report.rows.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} · #{r.id}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="hr-check">
                    <input name="confirmed" type="checkbox" required />
                    Verified outstanding
                  </label>
                  <button className="hr-button">Include reimbursement</button>
                </form>
              ))}
            </details>
          )}
          <section className="hr-panel">
            <h2 className="font-semibold mb-3">Employee breakdown</h2>
            {report.rows.map((r) => (
              <details key={r.id} className="border-t py-3" open={!!r.issues.length}>
                <summary className="cursor-pointer">
                  <strong>{r.name}</strong> · {(r.minutes / 60).toFixed(2)} h · {money(r.gross)} gross
                  {r.expenses > 0 && ` · ${money(r.expenses)} expenses`}
                  {r.issues.length > 0 && ' · Review'}
                </summary>
                <div className="text-sm space-y-2 mt-3 break-words">
                  {r.issues.map((s, i) => (
                    <p key={i} className="text-rose-800">
                      {s}
                    </p>
                  ))}
                  {r.sickness.map((s, i) => (
                    <p key={i}>
                      {s.work_date} · {s.employer} · {s.location} · {s.status} · {s.used} paid days recorded
                      this year to date
                    </p>
                  ))}
                  {r.notes.map((s, i) => (
                    <p key={i}>{s}</p>
                  ))}
                  {r.items.map((i) => (
                    <form key={i.id} action={save}>
                      {fields}
                      <button className="hr-link" name="void" value={i.id}>
                        Remove {i.reference} · {i.day}
                      </button>
                    </form>
                  ))}
                </div>
              </details>
            ))}
          </section>
          <section className="hr-panel">
            {report.blocked ? (
              <p role="alert">
                Resolve flagged shifts, rates, expenses or sickness entries and check the employee list before
                export.
              </p>
            ) : (
              <>
                <form action={submit} className="grid gap-4">
                  {fields}
                  <input type="hidden" name="revision" value={report.revision} />
                  <label>
                    <input type="checkbox" name="checked" required /> I reviewed this employer’s staff,
                    holiday benefits, sick pay, expenses and totals.
                  </label>
                  <button className="hr-button">Submit for approval</button>
                </form>
                <form action="/hr/payroll/export" className="flex flex-wrap gap-4 mt-4">
                  {fields}
                  <input type="hidden" name="revision" value={report.revision} />
                  <label>
                    <input type="checkbox" name="checked" required /> I reviewed the draft for export
                  </label>
                  <button className="hr-link" name="format" value="pdf">
                    Draft PDF
                  </button>
                  <button className="hr-link" name="format" value="csv">
                    Draft CSV
                  </button>
                </form>
              </>
            )}
          </section>
        </>
      )}
    </StaffInputShell>
  );
}
