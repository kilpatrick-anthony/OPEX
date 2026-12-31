import { staffPrompt } from '@/lib/staffBrand';
import { getCompany } from '@/lib/companyServer';
import Link from 'next/link';
import { getHrText } from '@/lib/hrLocaleServer';
import { getMyPulse, getPulseReport } from '@/lib/hrPulseDb';
import { pulseChoices, pulseAlert, pulseDateOffset } from '@/lib/hrPulse';
import type { HrActor } from '@/lib/hrAccess';
import { submitPulse } from './actions';

export async function PulseCard({ pulse }: { pulse: Awaited<ReturnType<typeof getMyPulse>> }) {
  if (!pulse) return null;
  const {company} = await getCompany();
  const t = getHrText();
  return <section className="mb-5 rounded-2xl border border-violet-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="pulse-heading">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="pulse-heading" className="text-sm font-semibold text-violet-800">{t('Weekly team pulse')}</h2>
      <span className="text-xs font-medium text-slate-500">{t('Optional · Anonymous scores')}</span>
    </div>
    {pulse.responded ? <p className="mt-3 text-sm font-medium text-emerald-800">{t('Thank you. Your response has been counted.')}</p> :
      <form className="mt-3" action={submitPulse}>
        <input type="hidden" name="week" value={pulse.week_start}/>
        <fieldset>
          <legend className="text-lg font-semibold text-slate-900">{staffPrompt(pulse.question, company.name, t)}</legend>
          <div className="mt-3 grid grid-cols-5 gap-1 sm:gap-3">
            {pulseChoices.map(choice => <button key={choice.score} name="score" value={choice.score} type="submit"
              className="flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-2 text-center hover:border-violet-400 hover:bg-violet-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-700">
              <span className="text-2xl sm:text-3xl" aria-hidden="true">{choice.face}</span>
              <span className="text-xs font-medium leading-tight text-slate-700">{t(choice.label)}</span>
            </button>)}
          </div>
        </fieldset>
        <p className="mt-3 text-xs leading-relaxed text-slate-500">{t('One answer per week. Managers see grouped results after the week closes, with at least five responses.')}</p>
      </form>}
  </section>;
}

export async function PulseDashboard({ actor }: { actor: HrActor }) {
  const [pulse, report] = await Promise.all([
    getMyPulse(actor),
    actor.isDirector || actor.stores.length ? getPulseReport(actor,2) : [],
  ]);
  const latest = report[0];
  const previous = report[1];
  const sameWeekQuestion = Boolean(latest && previous && previous.question===latest.question && previous.weekStart===pulseDateOffset(latest.weekStart,-7));
  const companyAlert = pulseAlert(latest?.company ?? null, previous?.company ?? null, sameWeekQuestion);
  const alerts = latest?.locations.filter(location => pulseAlert(location.metric,
    previous?.locations.find(item=>item.id===location.id)?.metric ?? null,
    sameWeekQuestion)) ?? [];
  return <>
    <PulseCard pulse={pulse}/>
    {(actor.isDirector || actor.stores.length>0) && <Link href="/hr/pulse" className="mb-5 block rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-violet-400">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-violet-950">Team pulse & morale</h2>
        <span className="text-sm font-medium text-violet-800">View trends →</span>
      </div>
      {latest && (latest.company || latest.locations.some(location => location.metric)) ?
        <p className="mt-2 text-sm text-slate-600">{`Week of ${latest.weekStart.split('-').reverse().join('/')} · `}{latest.company ? `Company score ${latest.company.score.toFixed(1)}/5 · ` : ''}
          {latest.locations.filter(location=>location.metric).map(location=>`${location.name} ${location.metric!.score.toFixed(1)}/5`).join(' · ')}</p>
        : <p className="mt-2 text-sm text-slate-600">Awaiting sufficient responses from completed weeks.</p>}
      {companyAlert && <p className="mt-2 text-sm font-semibold text-amber-800">Company-wide: {companyAlert}.</p>}
      {alerts.length>0 && <p className="mt-2 text-sm font-semibold text-amber-800">{alerts.length} {alerts.length===1?'location needs':'locations need'} a morale follow-up.</p>}
    </Link>}
  </>;
}

