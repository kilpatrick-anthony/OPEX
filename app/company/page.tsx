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
import { BrandEditor } from './BrandEditor';
import { parseCompany } from '@/lib/company';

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
  ['saved', 'Settings saved.'],
  ['invalid', 'Check the names and logo address. Use HTTPS or leave the logo blank.'],
  ['error', 'Unable to save settings. Please try again.'],
  ['stale', 'Another admin saved changes. Review the latest values before saving again.'],
]);

export default async function Settings({ searchParams }: { searchParams: { result?: string } }) {
  await requireAdmin();
  const { company, revision, initial } = await getCompany();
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
      <Link href="/company/directory" className="hr-link inline-block py-3">My company directory →</Link>
      <BrandEditor key={revision} initial={company} resetBrand={initial} revision={revision} submit={update} />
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
