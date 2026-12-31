import { ShiftEditor } from './ShiftEditor';
import { foodLessons,readShiftPlan,publishShiftPlan } from '@/lib/shiftPlanServer';
import { StarterEditor } from './StarterEditor';
import { readStarterPolicy, writeStarterPolicy } from '@/lib/starterPolicyServer';
import { ExportCheck } from './PortalCheck';
import { dedicated, workspaceConnection } from '@/lib/workspaceDb';
import { ModulePicker } from './ModulePicker';
import { setModules } from '@/lib/moduleSettings';
import '@/app/hr/hr.css';
import { getHrActor } from '@/lib/hrAccess';
import { scope } from '@/lib/companyServer';
import { policy, savingRules } from '@/lib/rosterRules';
import { rosterDatabase } from '@/lib/hrRosterDb';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getInternalUser } from '@/lib/internalUser';
import { getCompany, getModules, saveCompany } from '@/lib/companyServer';
import { BrandEditor } from './BrandEditor';
import { parseCompany } from '@/lib/company';

async function requireAdmin() {
  const user = await getInternalUser();
  if (user?.role !== 'super_admin') redirect('/portal');
  return user;
}

async function saveLessons(form:FormData){
 'use server';
 const user=await requireAdmin();
 if(!(await getModules()).enabled.includes('hr'))redirect('/company');
 let result='lessonsInvalid';
 try{
 const rev=String(form.get('revision'));
 if(/^\d+$/.test(rev)) result=await publishShiftPlan(user.id,Number(rev),JSON.parse(String(form.get('lessons'))));
 }catch{redirect('/company?result=error')}
 revalidatePath('/company');
 revalidatePath('/hr/skills');
 redirect('/company?result='+result);
}

async function saveStarter(form:FormData) {
  'use server';
  const user=await requireAdmin();
  if (!(await getModules()).enabled.includes('hr')) redirect('/company');
  let result='policyInvalid';
  try {
    const revision=String(form.get('revision'));
    if (/^\d+$/.test(revision)) {
      result=await writeStarterPolicy(user.id,Number(revision),JSON.parse(String(form.get('policy'))));
    }
  } catch { redirect('/company?result=error'); }
  revalidatePath('/company');
  revalidatePath('/hr','layout');
  revalidatePath('/admin/people','layout');
  redirect('/company?result='+result);
}

async function changeModules(form:FormData){
  'use server';
  const user=await requireAdmin();
  const result=await setModules(user.id,form.getAll('module'),Number(form.get('revision')));
  revalidatePath('/', 'layout');
  redirect('/company?result='+result);
}

async function saveRoster(form: FormData) {
  'use server';
  await requireAdmin();
  if (!(await getModules()).enabled.includes('hr')) redirect('/company');
  const actor = await getHrActor();
  if (!actor?.isAdmin || !['policy', 'accrual'].includes(String(form.get('action')))) redirect('/portal');
  let saved = false;
  try {
    saved = await savingRules(actor, form);
  } catch {
    redirect('/company?result=error');
  }
  revalidatePath('/hr/roster');
  revalidatePath('/company');
  redirect(saved ? '/company?result=saved' : '/company?result=review');
}

async function update(form: FormData) {
  'use server';
  await requireAdmin();
  const revision = Number(form.get('revision'));
  const values = Object.fromEntries([...form].map(([key, value]) => [key, String(value)]));
  const company = parseCompany(values);
  if (!company || !Number.isInteger(revision) || revision < 0) redirect('/company?result=invalid');
  let saved;
  try {
    saved = await saveCompany(company, revision);
  } catch {
    redirect('/company?result=error');
  }
  revalidatePath('/', 'layout');
  redirect(saved ? '/company?result=saved' : '/company?result=stale');
}

const messages = new Map([
  [
    'review',
    'Check your settings and choose a unique effective date for each rate. Refresh before retrying.',
  ],
  ['lessonsInvalid','Check all six lessons and quiz answers.'],
  ['policyInvalid', 'Review the onboarding checklist and job titles.'],
  ['modules', 'Choose at least one workspace included in your package.'],
  ['saved', 'Settings saved.'],
  ['invalid', 'Check the names and links. Use HTTPS for public links or leave them blank.'],
  ['error', 'Unable to save settings. Please try again.'],
  ['stale', 'Another admin saved changes. Review the latest values before saving again.'],
]);

export default async function Settings({ searchParams }: { searchParams: { result?: string } }) {
  await requireAdmin();
  const { company, revision, initial } = await getCompany();
  const modules=await getModules();
  const { identity } = await workspaceConnection();
  const people=modules.enabled.includes('hr');
  const shifts=people?await readShiftPlan().catch(()=>null):null;
  const starter = people ? await readStarterPolicy().catch(()=>null) : null;
  const settings = people ? await policy().catch(() => null) : null;
  const sql = settings ? await rosterDatabase() : null;
  const rates = sql
    ? await sql`SELECT effective::text,percent FROM hr_accrual_rates WHERE scope=${scope} ORDER BY effective DESC`
    : [];
  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <Link href="/portal" className="font-semibold">
        ← Workspaces
      </Link>
      <h1 className="my-5 text-3xl font-semibold">Company settings</h1>
      <p role="status">
        {revision < 0
          ? 'Settings storage unavailable. Showing defaults.'
          : messages.get(searchParams.result || '')}
      </p>
      {!dedicated && <Link href="/company/directory" className="hr-link inline-block py-3">Client dashboard →</Link>}
      <form className="workspace-card mt-4 grid gap-4 p-5" key={'modules-'+modules.revision} action={changeModules}>
        <input type="hidden" name="revision" value={modules.revision}/>
        <ModulePicker company={company} {...modules}/>
        <p className="text-sm text-slate-600">Choose at least one. Disabling a workspace pauses access for everyone, including administrators. Records and individual permissions are kept.</p>
        <button className="brand-bar rounded-xl p-3 font-semibold">Save workspaces</button>
      </form>
      {identity && <ExportCheck report={{
        format: 'portal-check-v1', ...identity, created: Date.now(),
        available: modules.available, enabled: modules.enabled,
      }} />}
      <BrandEditor key={revision} initial={company} resetBrand={initial} revision={revision} submit={update} />
      {people && (starter ? <StarterEditor key={'starter-'+starter.revision} {...starter} save={saveStarter}/> : <p>Onboarding settings unavailable.</p>)}
      {people && (shifts?<ShiftEditor key={'lessons-'+shifts.revision} revision={shifts.revision} initial={shifts.lessons} food={foodLessons} save={saveLessons}/>:<p>Shift lessons unavailable.</p>)}
      {!people ? null : settings ? (
        <section className="workspace-card mt-4 grid gap-5 p-5">
          <h2 className="text-lg font-semibold">Roster settings</h2>
          <form className="hr-form" action={saveRoster} key={settings.revision}>
            <input type="hidden" name="revision" value={settings.revision} />
            <label>
              Minutes allowed before a shift
              <input type="number" min="0" max="240" required name="early" defaultValue={settings.early} />
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="alerts" defaultChecked={settings.alerts} />
              Allow opt-in shift alerts
            </label>
            <button name="action" value="policy" className="brand-bar rounded-xl p-3">
              Save roster settings
            </button>
          </form>
          <h2 className="text-lg font-semibold">Holiday accrual</h2>
          <p className="text-sm">
            Set a percentage of approved paid shift hours for this company's projections. A new rate applies
            from its effective date until the next rate starts. Payroll balances take precedence.
          </p>
          {rates.map((r) => (
            <p key={r.effective}>
              {r.effective} · {r.percent}%
            </p>
          ))}
          <form className="hr-form" action={saveRoster}>
            <label>
              Effective from
              <input type="date" name="day" required />
            </label>
            <label>
              Accrual (%)
              <input type="number" step="0.01" min="0" max="100" name="percent" required />
            </label>
            <button className="brand-bar rounded-xl p-3" name="action" value="accrual">
              Add rate
            </button>
          </form>
        </section>
      ) : (
        <p>Roster settings unavailable.</p>
      )}
    </main>
  );
}
