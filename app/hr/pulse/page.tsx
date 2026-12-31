import { staffPrompt } from '@/lib/staffBrand';
import { getCompany } from '@/lib/companyServer';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { getHrActor } from '@/lib/hrAccess';
import { getMyPulse, getPulseReport, getPulseSettings } from '@/lib/hrPulseDb';
import { pulseAlert, pulseDateOffset, type PulseMetric } from '@/lib/hrPulse';
import { PulseCard } from './pulseCard';
import { updatePulseSettings } from './actions';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: 'Team Pulse' + ' | ' + company.name };
}

function Result({ metric, alert }: { metric: PulseMetric | null; alert: string | null }) {
  if (!metric) return <p className="text-sm text-slate-500">Insufficient responses for reporting</p>;
  return <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
    <span className="text-lg font-semibold tabular-nums text-violet-950">{metric.score.toFixed(1)}/5</span>
    <progress max={5} value={metric.score} className="h-2 w-24 accent-violet-700" aria-label="Average morale score"/>
    <span className="text-sm text-slate-600">{metric.participation}% participation ({metric.responses}/{metric.invited})</span>
    {alert && <span className="text-sm font-semibold text-amber-800">{alert}</span>}
  </div>;
}

export default async function TeamPulse({ searchParams }: { searchParams: { weeks?: string; result?: string } }) {
  const { company } = await getCompany();
  const actor = await getHrActor();
  if (!actor) redirect('/portal');
  const weeks = searchParams.weeks==='4' ? 4 : searchParams.weeks==='8' ? 8 : 12;
  const manages = actor.isDirector || actor.stores.length>0;
  const pulse = await getMyPulse(actor);
  const [report, settings] = await Promise.all([
    manages ? getPulseReport(actor,weeks) : [],
    actor.isDirector ? getPulseSettings(actor) : null,
  ]);
  return <StaffInputShell title="Team Pulse" description="A quick weekly check-in on how our teams are feeling.">
    {searchParams.result==='saved' && <p role="status" className="hr-panel text-sm text-emerald-800">Your response has been counted.</p>}
    {searchParams.result==='settings' && <p role="status" className="hr-panel text-sm text-emerald-800">Settings saved for future weekly checks.</p>}
    {searchParams.result==='error' && <p role="status" className="hr-panel text-sm text-amber-800">This change could not be saved. If you have already answered, you do not need to answer again.</p>}
    <PulseCard pulse={pulse}/>
    {!pulse && !manages && <p className="hr-panel">No pulse question is available for your account this week.</p>}
    {manages && <section className="hr-panel space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-violet-950">Morale trends</h2>
        <nav className="flex gap-2 text-sm" aria-label="Reporting period">
          {[4,8,12].map(value=><Link key={value} href={`/hr/pulse?weeks=${value}`} aria-current={weeks===value?'page':undefined}
            className={weeks===value?'rounded-lg bg-violet-100 px-3 py-1 font-semibold text-violet-900':'rounded-lg px-3 py-1 text-slate-600 hover:bg-slate-100'}>{value} weeks</Link>)}
        </nav>
      </div>
      <p className="text-xs leading-relaxed text-slate-600">Completed Monday–Sunday checks only. Participation uses the eligible personal accounts invited at the start of each check. Individual participation records are cleared after the week closes. Scores below five responses are hidden. Company results may also be withheld to protect small groups. Compare like-for-like questions when assessing changes.</p>
      {!report.length && <p className="text-sm text-slate-600">Completed pulse checks will appear here.</p>}
      {report.map((week,index)=>{
        const previous=report[index+1];
        const same=previous?.question===week.question && previous.weekStart===pulseDateOffset(week.weekStart,-7);
        return <article key={week.weekStart} className="rounded-xl border border-slate-200 p-4">
          <h3 className="font-semibold text-slate-900">Week of {week.weekStart.split('-').reverse().join('/')}</h3>
          <p className="mb-3 text-sm text-slate-600">{staffPrompt(week.question, company.name)}</p>
          {actor.isDirector && <div className="mb-3 rounded-lg bg-violet-50 p-3">
            <h4 className="mb-1 text-sm font-semibold text-violet-900">Company-wide</h4>
            <Result metric={week.company} alert={pulseAlert(week.company,previous?.company ?? null,same)}/>
          </div>}
          <ul className="divide-y divide-slate-100">{week.locations.map(location=><li key={location.id} className="py-2">
            <h4 className="text-sm font-medium">{location.name}</h4>
            <Result metric={location.metric} alert={pulseAlert(location.metric,previous?.locations.find(item=>item.id===location.id)?.metric ?? null,same)}/>
          </li>)}</ul>
        </article>;
      })}
    </section>}
    {settings && <section className="hr-panel">
      <h2 className="text-xl font-semibold text-violet-950">Weekly scheduling</h2>
      <p className="mt-2 text-sm text-slate-600">A new check opens each Monday. Changes apply to the next unopened week. Keep the same question for the clearest morale trend, or enter up to twelve questions to rotate automatically.</p>
      <form action={updatePulseSettings} className="hr-form">
        <label className="hr-check sm:col-span-2"><input type="checkbox" name="enabled" defaultChecked={settings.enabled}/> Enable recurring weekly pulse checks</label>
        <label className="sm:col-span-2">Questions (one per line)<textarea name="questions" defaultValue={settings.questions.map(question => staffPrompt(question, company.name)).join('\n')} rows={4} required maxLength={2891}/></label>
        <div><button className="hr-button" type="submit">Save schedule</button></div>
      </form>
    </section>}
  </StaffInputShell>;
}

