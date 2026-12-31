import Link from 'next/link';
import { redirect, notFound } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { getHrActor } from '@/lib/hrAccess';
import { groups, storeReport, type StoreRow } from '@/lib/storeReport';
import { offset } from '@/lib/rosterPlanning';

function display(day: string) {
  return new Date(day).toLocaleDateString('en-IE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
export default async function Reports({ searchParams }: { searchParams: { week?: string; store?: string } }) {
  const actor = await getHrActor();
  if (!actor || (!actor.isDirector && !actor.stores.length)) redirect('/hr');
  const result = await storeReport(actor, searchParams.week, searchParams.store);
  if (!result) notFound();
  const { weeks, options, report } = result;
  const { weekStart, weekEnd, rows } = report;
  const query = new URLSearchParams({ week: weekStart, store: searchParams.store ?? '' });
  const download = '/hr/reports/export?' + query.toString() + '&format=';
  const active = rows.reduce((n, r) => n + r.active, 0);
  const tasks = rows.reduce((n, r) => n + (r.overdueTasks ?? 0), 0);
  const review = rows.reduce((n, r) => n + (r.awaitingReview ?? 0), 0);
  const shifts = rows.some((r) => r.publishedShifts);
  return (
    <StaffInputShell
      title="Store reports"
      description="Compare staffing, compliance, tasks and time worked across your locations."
    >
      <section className="hr-panel">
        <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] items-end" method="get" action="/hr/reports">
          <label className="text-sm font-semibold">
            Week starting
            <select name="week" className="w-full rounded-lg border p-3 mt-1" defaultValue={weekStart}>
              {weeks.map((day) => (
                <option key={day} value={day}>
                  {display(day)} – {display(offset(day, 6))}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold min-w-0">
            Location
            <select
              name="store"
              className="w-full rounded-lg border p-3 mt-1"
              defaultValue={searchParams.store ?? ''}
            >
              <option value="">All my locations</option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
          <button className="hr-button justify-center">Apply</button>
        </form>
        <div className="mt-4 flex flex-wrap gap-4 text-sm">
          <a className="hr-link" href={download + 'csv'}>
            Download CSV
          </a>
          <a className="hr-link" href={download + 'json'}>
            Download JSON
          </a>
        </div>
      </section>
      {!rows.length ? (
        <p className="hr-panel">No locations available.</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 text-sm">
            {[
              [active, 'Active staff today'],
              [rows.some((r) => r.overdueTasks !== null) ? tasks : '—', 'Overdue tasks today'],
              [shifts ? review : '—', 'Shifts to review this period'],
            ].map(([value, label]) => (
              <div key={label} className="rounded-xl border bg-white p-3">
                <strong className="text-2xl block tabular-nums">{value}</strong>
                {label}
              </div>
            ))}
          </div>
          <p className="text-sm text-slate-600">
            Staff and attendance follow the current home store. Shifts and tasks follow the work location. A
            dash means unavailable or inapplicable.
          </p>
          {groups.map((group, i) => {
            const columns = Object.entries(group.columns);
            return (
              <div key={group.title} className="space-y-3">
                {i === 0 && (
                  <h2 className="text-xl font-semibold">Current position · {display(report.asOf)}</h2>
                )}
                {i === 2 && (
                  <h2 className="text-xl font-semibold">
                    {display(weekStart)} – {display(weekEnd)}
                  </h2>
                )}
                <section className="hr-panel">
                  <h3 className="font-semibold mb-3">{group.title}</h3>
                  <table className="store-report w-full text-sm text-right tabular-nums">
                    <thead>
                      <tr className="text-slate-600">
                        <th className="text-left">Location</th>
                        {columns.map(([key, label]) => (
                          <th key={key} scope="col" className="p-2">
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.id} className="border-t">
                          <th scope="row" className="text-left py-3 px-2">
                            {row.name}
                            {row.inactive ? ' (inactive)' : ''}
                          </th>
                          {columns.map(([key, label]) => (
                            <td className="p-2" key={key} data-label={label}>
                              {row[key as keyof StoreRow] ?? '—'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {i === 2 && (
                    <p className="text-xs mt-3 text-slate-600">
                      Approved hours exclude unpaid breaks and outstanding shifts. Previous week hours appear
                      only when all published shifts are approved.
                    </p>
                  )}
                  {i === 3 && (
                    <p className="text-xs mt-3 text-slate-600">
                      Late shifts use verified records. Sick days include classified absences only. Pending
                      entries need review.
                    </p>
                  )}
                </section>
              </div>
            );
          })}
          <nav className="flex flex-wrap gap-4">
            <Link className="hr-link" href="/hr/tasks">
              Store tasks
            </Link>
            <Link className="hr-link" href="/hr/roster">
              Roster
            </Link>
            <Link className="hr-link" href="/hr/compliance">
              Compliance
            </Link>
            {actor.isDirector && (
              <Link className="hr-link" href={'/hr/attendance?date=' + weekStart}>
                Attendance
              </Link>
            )}
          </nav>
        </>
      )}
    </StaffInputShell>
  );
}
