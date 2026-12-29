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

async function update(form: FormData) {
  'use server';
  await requireAdmin();
  const revision = Number(form.get('revision'));
  const values = Object.fromEntries([...form].map(([key,value]) => [key, String(value)]));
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

const labels: Record<keyof Company,string> = {
  name: 'Company name', colour: 'Brand colour', logo: 'Public logo URL (HTTPS)',
  opex: 'Expenses', hr: 'People', oaker: 'Standards',
};
const messages = new Map([
  ['saved','Settings saved.'],
  ['invalid','Check the names and logo address. Use HTTPS or leave the logo blank.'],
  ['error','Unable to save settings. Please try again.'],
  ['stale','Another admin saved changes. Review the latest values before saving again.'],
]);

export default async function Settings({ searchParams }: { searchParams: { result?: string } }) {
  await requireAdmin();
  const {company, revision} = await getCompany();
  return <main className="mx-auto max-w-xl px-4 py-8">
    <Link href="/portal" className="font-semibold">← Workspaces</Link>
    <h1 className="my-5 text-3xl font-semibold">Company settings</h1>
    <p role="status">{revision < 0 ? 'Settings storage unavailable. Showing defaults.' : messages.get(searchParams.result || '')}</p>
    <form key={revision} action={update} className="workspace-card mt-4 grid gap-4 p-5">
      <input type="hidden" name="revision" value={revision}/>
      {(Object.keys(labels) as (keyof Company)[]).map(key => <div key={key}>
        {key === 'opex' && <h2 className="mb-3 text-lg font-semibold">Workspace names</h2>}
        <label className="grid gap-1 font-medium">{labels[key]}
          <input name={key} type={key === 'colour' ? 'color' : 'text'} required={key !== 'logo'}
            className="h-11 w-full min-w-0 rounded-lg border px-3 font-normal"
            maxLength={key === 'logo' ? 1024 : 40} defaultValue={company[key]}/>
        </label>
        {key === 'logo' && <p className="mt-1 text-sm text-slate-600">Use a light logo for dark headers. Clear to display the company name.</p>}
      </div>)}
      <button disabled={revision < 0} className="brand-bar rounded-xl p-3 font-semibold">Save settings</button>
      <button disabled={revision < 0} name="reset" value="yes" formNoValidate className="py-2">Restore OAKBERRY defaults</button>
    </form>
  </main>;
}
