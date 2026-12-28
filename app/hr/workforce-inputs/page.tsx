import Link from 'next/link';
import { redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { getHrActor } from '@/lib/hrAccess';
import { attendancePeriods } from '@/lib/hrAttendance';
import { lastCompletedWeek } from '@/lib/hrWorkforceInputs';
import { listWorkforceInputs, workforceInputPeople } from '@/lib/hrWorkforceInputsDb';
import { dublinDate } from '@/lib/hrTypes';
import { isDate } from '@/lib/peopleDevelopmentDb';
import { saveWorkforceInputs } from './actions';

export const dynamic = 'force-dynamic';

export default async function WorkforceInputsPage({ searchParams }: { searchParams: { week?: string; result?: string } }) {
  const actor = await getHrActor();
  if (!actor?.isDirector) redirect('/hr');
  const last = lastCompletedWeek(dublinDate());
  const requested = searchParams.week;
  const week = requested && isDate(requested) && requested <= last.weekStart ? attendancePeriods(requested) : last;
  const [people, rows] = await Promise.all([workforceInputPeople(week.weekStart, week.weekEnd), listWorkforceInputs(week.weekStart)]);
  const existing = new Map(rows.map(row => [row.person_id, row]));
  const display = (amount: number | string | null | undefined) => amount == null ? '—' : Number(amount).toFixed(2);
  return <StaffInputShell title="Weekly workforce figures" description="Record approved roster hours and holiday tracker balances for the completed payroll week.">
    <Link href="/hr" className="hr-link text-sm">Back to HR dashboard</Link>
    {searchParams.result && <p role="status" className="hr-panel">{searchParams.result === 'saved' ? 'Workforce figures saved.' :
      searchParams.result === 'empty' ? 'No changes were entered.' : 'Check the source, hours, paired holiday figures and clear selections.'}</p>}
    <form className="hr-panel flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm">Choose a date in the payroll week<input type="date" name="week" max={last.weekEnd} defaultValue={week.weekStart} required/></label>
      <button className="hr-button">Show week</button>
    </form>
    <section className="hr-panel space-y-3">
      <h2 className="text-xl font-semibold">Week {week.weekStart} to {week.weekEnd}</h2>
      <p className="text-sm text-slate-600">Use scheduled working hours before sickness (including hours missed through illness). Enter roster hours only after reconciling all sickness entries for that employee and week. Enter zero where no hours were scheduled. Copy accrued and remaining hours from the approved holiday tracker as of Sunday, including its recorded carryover. Leave fields blank to retain existing figures. To remove an erroneous figure, use its clear checkbox. Corrections retain a revision history.</p>
      <form action={saveWorkforceInputs} className="space-y-4">
        <input type="hidden" name="week" value={week.weekStart}/>
        <label className="grid gap-1 text-sm">Approved report / tracker reference<input name="source" required maxLength={200} placeholder="Payroll week or roster / holiday tracker reference" className="rounded border border-slate-300 p-2"/></label>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b"><th className="p-2">Employee</th><th className="p-2">Roster hours</th><th className="p-2">Accrued holiday (h)</th><th className="p-2">Remaining holiday (h)</th></tr></thead>
            <tbody>{people.map(person => {
              const row = existing.get(person.id);
              return <tr key={person.id} className="border-b border-slate-100">
                <th scope="row" className="p-2 font-medium">{person.name}<span className="block text-xs font-normal text-slate-600">{person.store ?? 'Field based'}{person.archived_date ? ' · archived' : ''}</span></th>
                <td className="p-2"><input aria-label={person.name + ' roster hours'} type="number" step="0.01" min="0" max="168" name={'roster-' + person.id} placeholder={display(row?.roster_hours)} className="w-24 rounded border border-slate-300 p-2"/>
                  {row?.roster_hours != null && <label className="mt-1 block text-xs"><input type="checkbox" name={'clear-roster-' + person.id}/> Clear</label>}
                  {row?.roster_source && <span className="block max-w-32 break-words text-xs text-slate-500">{row.roster_source}</span>}</td>
                <td className="p-2"><input aria-label={person.name + ' accrued holiday hours'} type="number" step="0.01" min="0" max="999999.99" name={'accrued-' + person.id} placeholder={display(row?.holiday_accrued)} className="w-24 rounded border border-slate-300 p-2"/>
                  {row?.holiday_source && <span className="block max-w-32 break-words text-xs text-slate-500">{row.holiday_source}</span>}</td>
                <td className="p-2"><input aria-label={person.name + ' remaining holiday hours'} type="number" step="0.01" min="-999999.99" max="999999.99" name={'remaining-' + person.id} placeholder={display(row?.holiday_remaining)} className="w-24 rounded border border-slate-300 p-2"/>
                  {row?.holiday_remaining != null && <label className="mt-1 block text-xs"><input type="checkbox" name={'clear-holiday-' + person.id}/> Clear both holiday figures</label>}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        {people.length ? <button className="hr-button">Save figures</button> : <p>No employee profiles for this week.</p>}
      </form>
    </section>
  </StaffInputShell>;
}
