import { getCompany } from '@/lib/companyServer';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { getHrActor, listHrPeople } from '@/lib/hrAccess';
import type { HrPerson } from '@/lib/hrDb';
import { attendancePeriods, attendanceTotals, sickLeaveDays, type AttendanceEntry } from '@/lib/hrAttendance';
import { listAttendance } from '@/lib/hrAttendanceDb';
import { dublinDate } from '@/lib/hrTypes';
import { formId, isDate } from '@/lib/peopleDevelopmentDb';
import { saveAttendance, voidAttendance } from './actions';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: 'Attendance & Sick Leave' + ' | ' + company.name };
}
const money = (value: number) => value.toLocaleString('en-IE', { style: 'currency', currency: 'EUR' });

function EntryForm({ people, date, kind, entry }: { people: HrPerson[]; date: string; kind: AttendanceEntry['kind']; entry?: AttendanceEntry }) {
  const sickness = kind === 'sickness';
  return <form action={saveAttendance} className="hr-form">
    <input type="hidden" name="kind" value={kind}/>
    <input type="hidden" name="reportDate" value={date}/>
    {entry && <input type="hidden" name="entry" value={entry.id}/>}
    <label>Employee<select name="person" required defaultValue={entry?.person_id ?? ''}><option disabled value="">Choose employee</option>
      {people.map(person => <option key={person.id} value={person.id}>{person.name} — {person.store ?? 'Field based'}{person.archived_at ? ' (archived)' : ''}</option>)}</select></label>
    <label>Work date<input type="date" name="date" required max={dublinDate()} defaultValue={entry?.work_date ?? date}/></label>
    <label>Legal employer<input name="employer" required maxLength={120} defaultValue={entry?.employer ?? ''} placeholder="e.g. Berryoak Ltd"/></label>
    <label>Work location<input name="location" required maxLength={120} defaultValue={entry?.location ?? ''} placeholder="Store or field based"/></label>
    {sickness ? <>
      <label>Ordinarily scheduled hours<input name="scheduledHours" type="number" min="0.01" max="24" step="0.01" required defaultValue={entry?.scheduled_hours ?? ''}/></label>
      <label>Classification<select name="status" defaultValue={entry?.status ?? 'pending'}><option value="pending">Pending review</option><option value="paid">Statutory paid sick day</option><option value="unpaid">Unpaid sick day (confirmed)</option></select></label>
      <label className="flex items-center gap-2"><input type="checkbox" name="certified" defaultChecked={entry?.certified ?? false}/> Medical certification received</label>
      <label>Usual daily earnings (€), for statutory paid days<input name="normalDailyPay" type="number" min="0.01" step="0.01" max="100000" defaultValue={entry?.normal_daily_pay ?? ''}/></label>
      <label className="flex items-center gap-2"><input type="checkbox" name="eligible" defaultChecked={entry?.status === 'paid'}/> Confirm statutory eligibility, remaining entitlement and approved payroll classification</label>
      <p className="text-sm text-slate-600">For paid days, 70% of usual daily earnings, capped at €110. Check service, medical certification, ordinary working day and any illness spanning year-end before confirming.</p>
    </> : <>
      <label>Approved scheduled start<input name="scheduledStart" type="time" required defaultValue={entry?.scheduled_start ?? ''}/></label>
      <label>Actual clock-in<input name="actualStart" type="time" defaultValue={entry?.actual_start ?? ''}/></label>
      <label>Classification<select name="status" defaultValue={entry?.status ?? 'pending'}><option value="pending">Pending review</option><option value="verified">Verified shift</option><option value="excused">Authorised exception</option></select></label>
      <p className="text-sm text-slate-600">Minutes late are calculated from the approved start and actual clock-in. Check changed shifts, missing punches and overnight shifts before confirming.</p>
    </>}
    <label>Approved source or reference<input name="source" required maxLength={200} defaultValue={entry?.source ?? ''} placeholder="Sling report / payroll week reference (no medical details)"/></label>
    <div><button className="hr-button">{entry ? 'Save correction' : 'Save entry'}</button>{entry && <Link className="hr-link ml-3" href={`/hr/attendance?date=${date}`}>Cancel</Link>}</div>
  </form>;
}

export default async function AttendancePage({ searchParams }: { searchParams: { date?: string; person?: string; result?: string; edit?: string } }) {
  const actor = await getHrActor();
  if (!actor?.isDirector) redirect('/hr');
  const today = dublinDate();
  const date = searchParams.date && isDate(searchParams.date) && searchParams.date <= today ? searchParams.date : today;
  const { weekStart, weekEnd, month, year } = attendancePeriods(date);
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const [people, entries] = await Promise.all([
    listHrPeople(actor, true),
    listAttendance(weekStart < yearStart ? weekStart : yearStart, weekEnd > yearEnd ? weekEnd : yearEnd),
  ]);
  const personId = formId(searchParams.person);
  const visible = entries.filter(row => !personId || row.person_id === personId);
  const week = visible.filter(row => row.work_date >= weekStart && row.work_date <= weekEnd);
  const annual = visible.filter(row => row.work_date.startsWith(year));
  const monthly = annual.filter(row => row.work_date.startsWith(month));
  const periods = [['Week', week], ['Month', monthly], ['Calendar year', annual]] as const;
  const edit = entries.find(row => row.id === formId(searchParams.edit));
  const names = new Map(people.map(person => [person.id, person.name]));
  const rows = new Map<string, { person: string; employer: string; entries: AttendanceEntry[] }>();
  for (const row of annual) {
    const key = `${row.person_id}:${row.employer}`;
    const group = rows.get(key) ?? { person: names.get(row.person_id) ?? 'Archived employee', employer: row.employer, entries: [] };
    group.entries.push(row);
    rows.set(key, group);
  }
  const employeePeriods = new Map<number, { week: AttendanceEntry[]; month: AttendanceEntry[]; year: AttendanceEntry[] }>();
  for (const [period, records] of [['week', week], ['month', monthly], ['year', annual]] as const) {
    for (const record of records) {
      const group = employeePeriods.get(record.person_id) ?? { week: [], month: [], year: [] };
      group[period].push(record);
      employeePeriods.set(record.person_id, group);
    }
  }
  return <StaffInputShell title="Attendance & Sick Leave" description="Review confirmed punctuality and sickness records by week, month and calendar year.">
    {searchParams.result && <p role="status" className="hr-panel">{searchParams.result === 'saved' ? 'Attendance entry saved.' : searchParams.result === 'voided' ? 'Entry excluded from totals. Revision history retained.' : 'The entry could not be saved. Check dates, eligibility, required fields and duplicate entries.'}</p>}
    <form className="hr-panel flex flex-wrap items-end gap-3 text-sm">
      <label className="grid gap-1">Reporting date<input type="date" name="date" max={today} defaultValue={date} className="rounded-lg border border-slate-300 p-2"/></label>
      <label className="grid gap-1">Employee<select name="person" defaultValue={personId ?? ''} className="rounded-lg border border-slate-300 p-2"><option value="">All employees</option>{people.map(person => <option key={person.id} value={person.id}>{person.name}{person.archived_at ? ' (archived)' : ''}</option>)}</select></label>
      <button className="hr-button">Apply filters</button>
    </form>
    <Link href="/hr/workforce-inputs" className="hr-link text-sm">Enter approved weekly roster and holiday figures</Link>
    <p className="text-sm text-slate-600">Week {weekStart} to {weekEnd} · Month {month} · Calendar year {year}. Totals reflect entered records only. Missing reports and pending entries require review.</p>
    <div className="grid gap-3 md:grid-cols-3">{periods.map(([label, records]) => {
      const total = attendanceTotals(records);
      return <section className="hr-panel" key={label}><h2 className="text-lg font-semibold">{label}</h2>
        <p className="mt-2 text-sm"><strong>{total.lateShifts}</strong> late shifts · <strong>{total.lateMinutes}</strong> minutes late</p>
        <p className="text-sm"><strong>{total.paid}</strong> paid · <strong>{total.unpaid}</strong> unpaid sick days</p>
        <p className="text-sm">{total.sickHours.toFixed(2)} sick hours · {money(total.sickPay)} statutory sick pay</p>
        <p className="mt-2 text-sm text-slate-600">{total.records ? `${total.records} records · ${total.pending} pending` : 'No records entered'}</p>
      </section>;
    })}</div>
    <section className="hr-panel"><h2 className="text-xl font-semibold">Employee attendance breakdown</h2>
      <p className="mb-3 text-sm text-slate-600">Late shifts / minutes late, followed by paid / unpaid sick days. A dash indicates no records entered for that period.</p>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b"><th className="p-2">Employee</th><th className="p-2">Week</th><th className="p-2">Month</th><th className="p-2">Year</th></tr></thead>
        <tbody>{people.filter(person => (!personId || person.id === personId) && (!person.archived_at || employeePeriods.has(person.id))).map(person => {
          const group = employeePeriods.get(person.id);
          return <tr className="border-b" key={person.id}><td className="p-2">{person.name}<span className="block text-xs text-slate-600">{person.store ?? 'Field based'}</span></td>{(['week','month','year'] as const).map(period => {
            const total = attendanceTotals(group?.[period] ?? []);
            return <td className="p-2" key={period}>{total.records ? <>{total.lateShifts} / {total.lateMinutes} min<span className="block text-xs text-slate-600">{total.paid} paid / {total.unpaid} unpaid{total.pending ? ` · ${total.pending} pending` : ''}</span></> : '—'}</td>;
          })}</tr>;
        })}</tbody></table></div>
    </section>
    <section className="hr-panel"><h2 className="text-xl font-semibold">Employee annual balances</h2>
      <p className="mb-3 text-sm text-slate-600">Five statutory paid days per calendar year per eligible employee and employer. Balances are based on recorded paid days and must be reconciled with prior payroll. Check higher contractual entitlements separately.</p>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b"><th className="p-2">Employee / employer</th><th className="p-2">Late shifts / minutes</th><th className="p-2">Paid days</th><th className="p-2">Remaining</th><th className="p-2">Unpaid days</th><th className="p-2">Pending</th></tr></thead>
        <tbody>{[...rows.values()].sort((a,b) => a.person.localeCompare(b.person)).map(group => {
          const total = attendanceTotals(group.entries);
          return <tr key={`${group.entries[0].person_id}:${group.employer}`} className="border-b"><td className="p-2">{group.person}<span className="block text-xs text-slate-600">{group.employer}</span></td><td className="p-2">{total.lateShifts} / {total.lateMinutes}</td><td className="p-2">{total.paid}</td><td className="p-2">{Math.max(0, sickLeaveDays - total.paid)}{total.paid >= sickLeaveDays && <span className="block text-xs text-amber-800">{total.paid > sickLeaveDays ? 'Above annual limit — review' : 'Entitlement recorded as used'}</span>}</td><td className="p-2">{total.unpaid}</td><td className="p-2">{total.pending}</td></tr>;
        })}</tbody></table></div>
      {!rows.size && <p className="mt-3 text-sm">No annual records entered for this selection.</p>}
    </section>
    {edit ? <section className="hr-panel"><h2 className="text-xl font-semibold">Correct attendance entry</h2><EntryForm people={people} date={date} kind={edit.kind} entry={edit}/></section> : <>
      <details className="hr-panel"><summary className="cursor-pointer text-lg font-semibold">Record punctuality</summary><EntryForm people={people} date={date} kind="punctuality"/></details>
      <details className="hr-panel"><summary className="cursor-pointer text-lg font-semibold">Record sick leave</summary><EntryForm people={people} date={date} kind="sickness"/></details>
    </>}
    <section className="hr-panel"><h2 className="text-xl font-semibold">Weekly records</h2>
      {!week.length && <p className="mt-2 text-sm">No attendance records entered for this week.</p>}
      <ul className="divide-y divide-slate-200">{week.map(row => <li key={row.id} className="space-y-1 py-3"><p className="font-medium">{names.get(row.person_id) ?? 'Archived employee'} · {row.location} · {row.work_date}</p>
        <p className="text-sm">{row.kind === 'punctuality' ? `Punctuality · ${row.scheduled_start} / ${row.actual_start ?? 'Clock-in pending'} · ${row.late_minutes === null ? row.status : `${row.late_minutes} minutes late`}` : `Sickness · ${row.status} · ${row.scheduled_hours} hours · ${row.sick_pay === null ? 'Pay pending' : money(Number(row.sick_pay))} · Certification ${row.certified ? 'received' : 'unconfirmed'}`}</p>
        <p className="text-xs text-slate-600">{row.employer} · {row.source}</p><Link className="hr-link text-sm" href={`/hr/attendance?date=${date}&edit=${row.id}`}>Correct entry</Link>
        <details className="text-sm"><summary className="cursor-pointer">Exclude invalid or duplicate entry</summary><form action={voidAttendance} className="mt-2 flex flex-wrap items-center gap-2"><input type="hidden" name="entry" value={row.id}/><input type="hidden" name="reportDate" value={date}/><label><input type="checkbox" name="confirm" required/> Confirm exclusion</label><button className="hr-button">Exclude</button></form></details>
      </li>)}</ul>
    </section>
  </StaffInputShell>;
}

