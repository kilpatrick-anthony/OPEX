import { getCompany } from '@/lib/companyServer';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { getHrActor, getHrPerson, listHrPeople, manages } from '@/lib/hrAccess';
import { dublinDate } from '@/lib/hrTypes';
import { workflowsDatabase } from '@/lib/hrWorkflowsDb';
import { leaverSteps } from '@/lib/hrWorkflows';
import { formId } from '@/lib/peopleDevelopmentDb';
import { changeLeaverPlan } from './actions';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: 'Leaver Checklists' + ' | ' + company.name };
}

export default async function LeaversPage({ searchParams }: { searchParams: { person?: string; result?: string } }) {
  const actor = await getHrActor();
  if (!actor || (!actor.isDirector && !actor.stores.length)) redirect('/hr');
  const selected = formId(searchParams.person);
  const scope = (await listHrPeople(actor, actor.isDirector)).filter((person) => manages(actor, person) && person.user_id !== actor.id);
  const person = selected ? await getHrPerson(actor, selected) : undefined;
  const eligible = person && person.user_id !== actor.id && manages(actor, person) ? person : undefined;
  const sql = await workflowsDatabase();
  const [plans, steps, login] = await Promise.all([
    sql`SELECT person_id,last_day::text,completed_at,cancelled_at FROM hr_leaver_plans
      WHERE person_id=ANY(${scope.map(({id}) => id)}::integer[]) ORDER BY completed_at NULLS FIRST,last_day,person_id`,
    eligible ? sql`SELECT st.step,u.name,to_char(st.completed_at AT TIME ZONE 'Europe/Dublin','YYYY-MM-DD') AS day
      FROM hr_leaver_steps st JOIN users u ON u.id=st.completed_by WHERE st.person_id=${eligible.id}` : [],
    eligible && actor.isAdmin && eligible.user_id ? sql`SELECT role,isactive FROM users WHERE id=${eligible.user_id}` : [],
  ]);
  const plan = plans.find((row) => row.person_id === eligible?.id);
  const open = plan && !plan.completed_at && !plan.cancelled_at && !eligible?.archived_at;
  const pending = plans.filter((row) => !row.cancelled_at);
  const names = new Map(scope.map((row) => [row.id, row.name]));
  const privilegedLogin = login[0]?.isactive && !['employee','field_team'].includes(login[0].role);

  return <StaffInputShell title="Leaver Checklists" description="Record the last working day and coordinate handover, payroll, access and records.">
    {searchParams.result && <p role="status" className="hr-panel">{searchParams.result === 'saved' ? 'Leaver checklist saved.' : 'The change could not be saved. Check the current plan and account status.'}</p>}
    <form className="hr-panel flex flex-wrap items-end gap-3 text-sm">
      <label className="grid gap-1">Employee<select name="person" required defaultValue={eligible && !eligible.archived_at ? eligible.id : ''} className="rounded-lg border border-slate-300 p-2">
        <option value="" disabled>Choose an employee</option>
        {scope.filter((row) => !row.archived_at).map((row) => <option key={row.id} value={row.id}>{row.name} · {row.store ?? 'Field based'}</option>)}
      </select></label>
      <button className="hr-button">Open checklist</button>
    </form>
    {selected && !eligible && <p className="hr-panel">This employee checklist is unavailable.</p>}
    {eligible && <section className="hr-panel">
      <div className="flex flex-wrap justify-between gap-2"><h2 className="text-xl font-semibold">{eligible.name}</h2>
        <Link className="hr-link text-sm" href={`/hr?person=${eligible.id}`}>Employee profile</Link></div>
      {(plan?.completed_at || eligible.archived_at) ? <p className="mt-2 text-sm">Profile archived{plan?.last_day && ` · Last working day ${plan.last_day}`}</p> :
        <form action={changeLeaverPlan} className="hr-form">
          <input type="hidden" name="person" value={eligible.id}/>
          <label>Last working day<input name="last_day" type="date" defaultValue={plan?.last_day} required/></label>
          <div className="self-end"><button className="hr-button" name="intent" value="save">{open ? 'Save date' : 'Start checklist'}</button></div>
        </form>}
      {(open || plan?.completed_at) && <ul className="mt-4 divide-y divide-slate-100">
        {Object.entries(leaverSteps).map(([key, title]) => {
          const done = steps.find((step) => step.step === key);
          return <li key={key} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div><h3 className="font-medium">{title}</h3>
              <p className="text-sm text-slate-600">{done ? `Done by ${done.name} · ${done.day}` : ['access','records'].includes(key) ? 'Director or Super Admin sign-off' : 'To do'}</p></div>
            {open && (actor.isDirector || ['handover','payroll'].includes(key)) &&
              <form action={changeLeaverPlan}>
                <input type="hidden" name="person" value={eligible.id}/><input type="hidden" name="step" value={key}/>
                <button className="hr-link text-sm" name="intent" value={done ? 'reopen' : 'complete'}>{done ? 'Reopen' : 'Mark done'}</button>
              </form>}
          </li>;
        })}
      </ul>}
      {open && <div className="mt-4 space-y-3 border-t border-slate-200 pt-4">
        {actor.isAdmin && (privilegedLogin ? <p className="text-sm text-slate-600">This profile has an active privileged or shared account. Review that account before archiving.</p>
          : steps.length === Object.keys(leaverSteps).length && plan.last_day <= dublinDate() ?
            <form action={changeLeaverPlan} className="space-y-3">
              <input type="hidden" name="person" value={eligible.id}/>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" name="confirmed" value="yes" required/>
                Confirm the employee has finished their final shift. Archiving also deactivates their linked employee login across the internal platform.</label>
              <button name="intent" value="archive" className="hr-button">Complete checklist and archive</button>
            </form> : <p className="text-sm text-slate-600">Complete all steps to make archiving available from the last working day.</p>)}
        <details><summary className="cursor-pointer text-sm text-violet-800">Cancel this checklist</summary>
          <form action={changeLeaverPlan} className="mt-2 space-y-2"><input type="hidden" name="person" value={eligible.id}/>
            <p className="text-sm text-slate-600">Cancelling resets the checklist steps.</p>
            <button name="intent" value="cancel" className="hr-link text-sm">Cancel leaver checklist</button>
          </form>
        </details>
      </div>}
    </section>}
    <section className="hr-panel"><h2 className="text-xl font-semibold">Leaver plans</h2>
      {!pending.length ? <p className="mt-2 text-sm text-slate-600">No leaver plans in this view.</p> :
        <ul className="mt-2 divide-y divide-slate-100">{pending.map((row) => <li key={row.person_id} className="py-2 text-sm">
          <Link className="hr-link" href={`/hr/leavers?person=${row.person_id}`}>{names.get(row.person_id)}</Link> · {row.last_day} · {row.completed_at ? 'Completed' : 'In progress'}
        </li>)}</ul>}
    </section>
  </StaffInputShell>;
}

