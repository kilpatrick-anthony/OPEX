import '@/app/hr/hr.css';
import { getHrActor } from '@/lib/hrAccess';
import { scope } from '@/lib/companyServer';
import { policy, savingRules } from '@/lib/rosterRules';
import { rosterDatabase } from '@/lib/hrRosterDb';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getInternalUser } from '@/lib/internalUser';
import { getCompany, saveCompany } from '@/lib/companyServer';
import { defaults, parseCompany, type Company } from '@/lib/company';

async function requireAdmin() {
  const user = await getInternalUser();
  if (user?.role !== 'super_admin') redirect('/portal');
}

async function saveRoster(form: FormData) {
  'use server';
  await requireAdmin();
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
  const company = form.get('reset') ? defaults : parseCompany(values);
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

const labels: Record<keyof Company, string> = {
  name: 'Company name',
  colour: 'Brand colour',
  logo: 'Public logo URL (HTTPS)',
  opex: 'Expenses',
  hr: 'People',
  oaker: 'Standards',
};
const messages = new Map([
  [
    'review',
    'Check your settings and choose a unique effective date for each rate. Refresh before retrying.',
  ],
  ['saved', 'Settings saved.'],
  ['invalid', 'Check the names and logo address. Use HTTPS or leave the logo blank.'],
  ['error', 'Unable to save settings. Please try again.'],
  ['stale', 'Another admin saved changes. Review the latest values before saving again.'],
]);

export default async function Settings({ searchParams }: { searchParams: { result?: string } }) {
  await requireAdmin();
  const { company, revision } = await getCompany();
  const settings = await policy().catch(() => null);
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
      <form key={revision} action={update} className="workspace-card mt-4 grid gap-4 p-5">
        <input type="hidden" name="revision" value={revision} />
        {(Object.keys(labels) as (keyof Company)[]).map((key) => (
          <div key={key}>
            {key === 'opex' && <h2 className="mb-3 text-lg font-semibold">Workspace names</h2>}
            <label className="grid gap-1 font-medium">
              {labels[key]}
              <input
                name={key}
                type={key === 'colour' ? 'color' : 'text'}
                required={key !== 'logo'}
                className="h-11 w-full min-w-0 rounded-lg border px-3 font-normal"
                maxLength={key === 'logo' ? 1024 : 40}
                defaultValue={company[key]}
              />
            </label>
            {key === 'logo' && (
              <p className="mt-1 text-sm text-slate-600">
                Use a light logo for dark headers. Clear to display the company name.
              </p>
            )}
          </div>
        ))}
        <button disabled={revision < 0} className="brand-bar rounded-xl p-3 font-semibold">
          Save settings
        </button>
        <button disabled={revision < 0} name="reset" value="yes" formNoValidate className="py-2">
          Restore OAKBERRY defaults
        </button>
      </form>
      {settings ? (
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
