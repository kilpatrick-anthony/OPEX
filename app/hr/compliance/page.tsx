import { getCompany } from '@/lib/companyServer';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { getHrActor, listHrPeople, manages } from '@/lib/hrAccess';
import { daysUntil, dublinDate } from '@/lib/hrTypes';
import { complianceExceptions, type ComplianceRecord } from '@/lib/hrWorkflows';
import { canOwnComplianceItem, listComplianceOwners, workflowsDatabase } from '@/lib/hrWorkflowsDb';
import { formId } from '@/lib/peopleDevelopmentDb';
import { saveComplianceFollowup } from './actions';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: 'Monday Compliance' + ' | ' + company.name };
}

export default async function CompliancePage({ searchParams }: { searchParams: { location?: string; test?: string; result?: string } }) {
  const actor = await getHrActor();
  if (!actor || (!actor.isDirector && !actor.stores.length)) redirect('/hr');
  const location = formId(searchParams.location);
  const includeTests = searchParams.test === '1';
  const people = (await listHrPeople(actor)).filter((person) => manages(actor, person) &&
    (includeTests || !person.name.startsWith('[TEST]')));
  const storeNames = new Map(people.filter((person) => person.store_id !== null)
    .map((person) => [person.store_id!, person.store ?? 'Unnamed store']));
  const scope = people.filter((person) => !location || person.store_id === location);
  const ids = scope.map((person) => person.id);
  const sql = await workflowsDatabase();
  const [records, followups, owners] = await Promise.all([
    sql`SELECT id,person_id,kind,title,status,due_date::text FROM hr_records WHERE person_id=ANY(${ids}::integer[])
      AND kind IN ('requirement','training','permit')`,
    sql`SELECT person_id,item_key,owner_id,due::text FROM hr_compliance_followups WHERE person_id=ANY(${ids}::integer[])`,
    listComplianceOwners(sql, actor),
  ]);
  const today = dublinDate();
  const recordsByPerson = new Map<number, ComplianceRecord[]>();
  for (const record of records as (ComplianceRecord & { person_id: number })[]) {
    const group = recordsByPerson.get(record.person_id) ?? [];
    group.push(record);
    recordsByPerson.set(record.person_id, group);
  }
  const assignmentByItem = new Map(followups.map((row) => [`${row.person_id}:${row.item_key}`, row]));
  const rows = scope.flatMap((person) => {
    const personRecords = recordsByPerson.get(person.id) ?? [];
    const permitIds = new Set(personRecords.filter((record) => record.kind === 'permit').map((record) => record.id));
    return complianceExceptions(personRecords, today).map((item) => ({
      person,
      item: !actor.isDirector && item.recordId && permitIds.has(item.recordId) ? { ...item, title: 'Work permission' } : item,
      followup: assignmentByItem.get(`${person.id}:${item.key}`),
    }));
  });
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const label = row.person.store ?? 'Field based';
    const group = groups.get(label) ?? [];
    group.push(row);
    groups.set(label, group);
  }

  return <StaffInputShell title="Monday Compliance" description="Review missing requirements, upcoming renewals and follow-ups by home location.">
    {searchParams.result && <p role="status" className="hr-panel">{searchParams.result === 'saved' ? 'Follow-up saved.' : 'The follow-up could not be saved.'}</p>}
    <form className="hr-panel flex flex-wrap items-end gap-3 text-sm">
      <label className="grid gap-1">Home location<select name="location" defaultValue={location ?? ''} className="rounded-lg border border-slate-300 p-2">
        <option value="">All my locations</option>
        {[...storeNames].sort((a,b) => a[1].localeCompare(b[1])).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label className="flex items-center gap-2 p-2"><input type="checkbox" name="test" value="1" defaultChecked={includeTests}/> Include test profiles</label>
      <button className="hr-button">Apply filters</button>
    </form>
    <div className="grid gap-3 sm:grid-cols-4">
      {[
        ['Employees checked', scope.length],
        ['Missing records', rows.filter(({item}) => item.status === 'Missing').length],
        ['Overdue items', rows.filter(({item}) => item.status === 'Overdue').length],
        ['Due within 30 days', rows.filter(({item}) => {
          const days = item.expires ? daysUntil(item.expires, today) : -1;
          return days >= 0 && days <= 30;
        }).length],
      ].map(([label,count]) => <section key={label} className="hr-panel">
        <h2 className="text-sm text-slate-600">{label}</h2><p className="mt-1 text-3xl font-semibold text-violet-950">{count}</p>
      </section>)}
    </div>
    {!groups.size && <p className="hr-panel">{scope.length ? 'No compliance exceptions in this view.' : 'No employee profiles in this view.'}</p>}
    {[...groups].sort(([a],[b]) => a.localeCompare(b)).map(([store, group]) => <section key={store} className="hr-panel">
      <h2 className="text-xl font-semibold">{store} <span className="text-sm font-normal text-slate-600">· {group.length} open items</span></h2>
      <ul className="mt-2 divide-y divide-slate-200">
        {group.map(({ person, item, followup }) => {
          const options = owners.filter((owner) => canOwnComplianceItem(owner, person.store_id));
          const assigned = options.find((owner) => owner.id === followup?.owner_id);
          return <li key={`${person.id}:${item.key}`} className="py-3">
            <Link href={`/hr?person=${person.id}${item.recordId ? `#record-${item.recordId}` : ''}`} className="hr-link">{person.name}</Link>
            <p className="text-sm">{item.title} · <strong>{item.status}</strong>{item.expires && <> · Record due <time>{item.expires}</time></>}</p>
            <p className="text-sm text-slate-600">{assigned?.name ?? 'Unassigned'}{followup?.due && <> · Follow up by <time>{followup.due}</time></>}</p>
            {options.length > 0 && <details className="mt-2"><summary className="cursor-pointer text-sm font-medium text-violet-800">Set follow-up</summary>
              <form action={saveComplianceFollowup} className="hr-form">
                <input type="hidden" name="person" value={person.id}/><input type="hidden" name="item" value={item.key}/>
                <input type="hidden" name="location" value={location ?? ''}/>
                <input type="hidden" name="test" value={includeTests ? '1' : ''}/>
                <label>Owner<select name="owner" defaultValue={assigned?.id ?? ''} required><option value="" disabled>Choose an owner</option>
                  {options.map((owner) => <option key={owner.id} value={owner.id}>{owner.name}</option>)}</select></label>
                <label>Follow-up due date<input type="date" name="due" defaultValue={followup?.due ?? ''} required/></label>
                <div><button className="hr-button">Save follow-up</button></div>
              </form></details>}
          </li>;
        })}
      </ul>
    </section>)}
  </StaffInputShell>;
}

