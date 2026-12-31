import { readStarterPolicy } from '@/lib/starterPolicyServer';
import { packFor } from '@/lib/starterPolicy';
import { getCompany } from '@/lib/companyServer';
import { getHrText } from '@/lib/hrLocaleServer';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { developmentDatabase, getDevelopmentActor, formId } from '@/lib/peopleDevelopmentDb';
import { getModules } from '@/lib/companyServer';
import { listCoachingFindings } from '@/lib/peopleOaker';
import { readShiftPlan,lessonArchive } from '@/lib/shiftPlanServer';
import { skillLabels } from '@/lib/peopleDevelopment';
import { onboardingPacks } from '@/lib/onboardingLessons';
import { assignFirstShifts, assignOakerCoaching, updateShiftTask, setSkillStatus } from './actions';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: 'Skills & Onboarding' + ' | ' + company.name };
}

export default async function SkillsPage({ searchParams }: { searchParams: { location?: string; person?: string; finding?: string; result?: string } }) {
  const { company } = await getCompany();
  const t = getHrText();
  const ctx = await getDevelopmentActor();
  if (!ctx?.hr) redirect('/staff/my-week');
  const sql = await developmentDatabase();
  const findingId = formId(searchParams.finding);
  const allowOaker = (await getModules()).enabled.includes('oaker') && (ctx.user.role === 'super_admin' || ctx.user.portalAccess.includes('oaker'));
  const [linkedFinding] = findingId ? await listCoachingFindings(ctx, null, findingId) : [];
  const location = linkedFinding?.store ?? formId(searchParams.location);
  const selected = formId(searchParams.person);
  const leadStores = ctx.hr.stores;
  const [roster, stores] = await Promise.all([
    sql`
      SELECT p.id, p.name, p.title, p.store_id, p.secondary_store_ids, s.name AS home,
        (${ctx.editor} OR (p.user_id IS DISTINCT FROM ${ctx.user.id} AND p.store_id = ANY(${leadStores}::integer[]))) AS can_manage
      FROM hr_people p LEFT JOIN stores s ON s.id = p.store_id
      WHERE p.archived_at IS NULL AND (${ctx.editor} OR p.user_id = ${ctx.user.id}
        OR p.store_id = ANY(${leadStores}::integer[]) OR p.secondary_store_ids && ${leadStores}::integer[])
        AND (${location}::integer IS NULL OR p.store_id = ${location} OR ${location} = ANY(p.secondary_store_ids))
      ORDER BY p.name, p.id
    `,
    sql`SELECT id, name FROM stores WHERE isactive ORDER BY name`,
  ]);
  const person = roster.find(p => p.id === selected && p.can_manage);
  const ids = roster.map(p=>p.id);
  const canLink = person && allowOaker;
  const [checks,tasks,findings,onboarding] = await Promise.all([
    sql`SELECT person_id, skill, location, status FROM hr_skill_checks WHERE person_id = ANY(${ids}::integer[])
      AND (location = 0 OR ${ctx.editor} OR location = ANY(${leadStores}::integer[]) OR person_id = ${ctx.hr.personId})
      ORDER BY location`,
    person ? sql`SELECT * FROM hr_shift_tasks WHERE person_id = ${person.id} ORDER BY status='complete', shift, id` : [],
    canLink ? listCoachingFindings(ctx, [person.store_id, ...person.secondary_store_ids].filter(s => s !== null)) : [],
    ctx.leader ? sql`WITH journeys AS (
      SELECT t.person_id, t.store_id, bool_and(t.status='complete') AS finished,
        extract(epoch FROM max(t.completed_at)-min(t.assigned_at))/86400.0 AS days
      FROM hr_shift_tasks t JOIN hr_people p ON p.id=t.person_id AND p.archived_at IS NULL
      WHERE t.shift IS NOT NULL AND t.person_id=ANY(${ids}::integer[])
        AND (${ctx.editor} OR p.store_id=ANY(${leadStores}::integer[]))
        AND (${location}::integer IS NULL OR t.store_id=${location})
      GROUP BY t.person_id,t.store_id HAVING count(*)=5
    ) SELECT count(*)::integer AS total,count(*) FILTER (WHERE finished)::integer AS finished,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY days) FILTER (WHERE finished) AS median FROM journeys` : [],
  ]);
  const plan=await readShiftPlan();
  const previous=Array.from(new Set(checks.map(c=>String(c.skill)))).filter(key=>!plan.lessons.some(l=>l.key===key));
  const history=await lessonArchive(previous);
  const standardSkills=[...plan.lessons,...previous.map(key=>({key,local:history.get(key)?.local??true,title:(history.get(key)?.title??'Skill')+' (previous)'}))];
  const names = new Map(stores.map(s=>[s.id,s.name]));
  const suggested = person ? packFor((await readStarterPolicy()).policy,person.title) : 'team';
  const packLocations = person ? stores.filter((store) =>
    [person.store_id, ...person.secondary_store_ids].includes(store.id) && (ctx.editor || leadStores.includes(store.id)) &&
    !tasks.some((task) => task.shift && task.store_id === store.id)
  ) : [];
  return <StaffInputShell title="Skills & Onboarding" description="Track the first five shifts, practical sign-offs and coaching follow-ups.">
    {searchParams.result && <p role="status">{t(searchParams.result === 'saved' ? 'Changes saved.' : 'The change could not be saved.')}</p>}
    {linkedFinding && <p className="rounded-xl bg-violet-100 p-3 text-sm text-violet-950">{company.oaker} action #{linkedFinding.id} · {linkedFinding.title}. Choose an employee to assign coaching.</p>}
    {onboarding[0]?.total > 0 && <section className="hr-panel"><h2 className="text-xl font-semibold">{t('Onboarding progress')}</h2>
      <p className="mt-1 text-sm text-slate-600">{onboarding[0].finished} of {onboarding[0].total} journeys signed off
        {onboarding[0].median !== null ? ` · Median ${Number(onboarding[0].median).toFixed(1)} days from assignment to sign-off` : ''}</p>
    </section>}
    {person && <section className="hr-panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">{person.name}</h2><Link className="hr-link text-sm" href={`/hr?person=${person.id}`}>Open HR profile</Link>
      </div>
      {packLocations.length > 0 &&
        <form action={assignFirstShifts} className="hr-form">
          <input type="hidden" name="revision" value={plan.revision}/>
          <input type="hidden" name="person" value={person.id}/>
          <label>First five shifts pack<select name="pack" defaultValue={suggested}>
            {Object.entries(onboardingPacks).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          <label>{t('Location')}<select name="location" defaultValue={packLocations.some((store) => store.id === person.store_id) ? person.store_id : packLocations[0].id}>
            {packLocations.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}
          </select></label>
          <div className="self-end"><button className="hr-button">Assign onboarding pack</button></div>
        </form>}
      {tasks.length > 0 && <ul className="mt-4 divide-y divide-slate-100">{tasks.map(task => <li className="py-3" key={task.id}>
        <p className="font-medium">{task.shift ? `${t('Shift {n}', {n:task.shift})} · ` : ''}{task.shift ? t(task.title) : task.title}</p>
        <p className="text-sm text-slate-600">{t(task.status === 'complete' ? 'Signed off' : task.status === 'ready' ? 'Awaiting sign-off' : 'To do')}{task.shift && task.store_id ? ` · ${names.get(task.store_id) ?? 'Archived location'}` : ''}{task.finding_id ? ` · ${company.oaker} action #${task.finding_id} · ${task.finding_title}` : ''}</p>
        {task.status === 'complete' ? task.evidence && <p className="mt-1 whitespace-pre-wrap text-sm">{task.evidence}</p> :
          task.lesson_key && !task.quiz_passed_at ? <p className="mt-1 text-sm text-violet-800">Awaiting employee knowledge check</p> :
          <form action={updateShiftTask} className="hr-form">
            <input type="hidden" name="task" value={task.id}/>
            <label>Sign-off evidence (optional)<input name="evidence" maxLength={2000}/></label>
            <div className="self-end"><button className="hr-button" name="intent" value="complete">Sign off</button></div>
          </form>}
      </li>)}</ul>}
      <details className="mt-4"><summary className="cursor-pointer font-semibold text-violet-800">Record a skill sign-off</summary>
        <form action={setSkillStatus} className="hr-form">
          <input type="hidden" name="person" value={person.id}/>
          <label>Skill<select name="skill">{plan.lessons.map(s=><option key={s.key} value={s.key}>{s.title}</option>)}</select></label>
          <label>Status<select name="status" defaultValue="signed_off">{Object.entries(skillLabels).map(([v,label])=><option value={v} key={v}>{label}</option>)}</select></label>
          <label>Location for site-specific skills<select name="location"><option value="">Home location</option>{stores.filter(s=>person.secondary_store_ids.includes(s.id)).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label>Evidence (optional)<input name="evidence" maxLength={2000}/></label>
          <div><button className="hr-button">Save skill</button></div>
        </form>
      </details>
      {canLink && <details className="mt-3" open={Boolean(linkedFinding)}><summary className="cursor-pointer font-semibold text-violet-800">Link coaching to a finding in {company.oaker}</summary>
        {!findings.length ? <p className="mt-2 text-sm text-slate-600">No {company.oaker} actions available for this employee’s locations.</p> :
          <form action={assignOakerCoaching} className="hr-form"><input type="hidden" name="person" value={person.id}/>
            <label>{company.oaker} action<select name="finding" defaultValue={linkedFinding?.id ?? findings[0]?.id} required>{findings.map(f=><option key={f.id} value={f.id}>#{f.id} · {f.store_name} · {f.title}</option>)}</select></label>
            <label>Coaching or refresher task<input name="title" maxLength={160} required /></label>
            <div><button className="hr-button">Assign coaching</button></div>
          </form>}
      </details>}
    </section>}
    <section className="hr-panel">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="text-xl font-semibold">{t('Skills matrix')}</h2><p className="text-sm text-slate-600">Shared-cover staff appear with their relevant skills. Private HR records keep their existing permissions.</p></div>
        <form className="flex items-end gap-2 text-sm" action="/hr/skills">
          <label className="grid gap-1">{t('Location')}<select name="location" defaultValue={location ?? ''} className="rounded-lg border border-slate-300 p-2"><option value="">All accessible locations</option>
            {stores.filter(s => ctx.editor || ctx.locations.includes(s.id)).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <button className="hr-button">{t('Filter')}</button>
        </form>
      </div>
      {!roster.length && <p className="mt-3 text-sm text-slate-600">{t('No employees in this view.')}</p>}
      {roster.length > 0 && <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[690px] text-left text-sm">
        <thead><tr className="border-b border-slate-200"><th scope="col" className="p-2">Employee</th>{standardSkills.map(skill=><th key={skill.key} scope="col" className="p-2">{skill.title}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{roster.map(row=><tr key={row.id}>
          <th scope="row" className="p-2"><div>{row.can_manage ? <Link className="hr-link" href={`/hr/skills?person=${row.id}${linkedFinding ? `&finding=${linkedFinding.id}` : ""}`}>{row.name}</Link> : row.name}</div>
            <div className="text-xs font-normal text-slate-600">{row.home ?? 'Field based'}</div></th>
          {standardSkills.map(skill=>{
            const rows = checks.filter(c=>c.person_id===row.id && c.skill===skill.key && (!skill.local || !location || location===c.location));
            return <td key={skill.key} className="p-2 align-top">
              {rows.length ? rows.map(c=><span key={c.location} className="mb-1 block rounded-md bg-violet-50 px-1.5 py-1 text-xs text-violet-950">{skillLabels[c.status as keyof typeof skillLabels]}{c.location ? ` · ${names.get(c.location) ?? 'Archived site'}` : ''}</span>) : <span aria-label="No sign-off">—</span>}
            </td>;
          })}
        </tr>)}</tbody>
      </table></div>}
    </section>
  </StaffInputShell>;
}


