import { getCompany } from '@/lib/companyServer';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { getInternalUser } from '@/lib/internalUser';
import { getHrActor } from '@/lib/hrAccess';
import { accessibleHelp } from '@/lib/hrHelp';
import { getHrText } from '@/lib/hrLocaleServer';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: company.hr + ' Help' + ' | ' + company.name };
}

export default async function HrHelpPage({ searchParams }: { searchParams: { q?: string } }) {
  const { company } = await getCompany();
  const user = await getInternalUser();
  if (!user) redirect('/login');
  const actor = await getHrActor();
  const t = getHrText();
  const query = typeof searchParams.q === 'string' ? searchParams.q.trim().slice(0,120) : '';
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const guides = accessibleHelp(user.role, actor, company.ideas).filter(({ destination, title, steps }) => {
    const haystack = [destination.label, t(destination.label), title, ...steps].join(' ').toLowerCase();
    return terms.every(term => haystack.includes(term));
  });
  return <StaffInputShell title="Help" description="Find step-by-step guides for the HR tools you can access.">
    <form action="/staff/help" className="hr-panel flex flex-wrap items-end gap-3 text-sm">
      <label className="grid grow gap-1 font-medium">
        Search help
        <input type="search" name="q" maxLength={120} defaultValue={query} className="rounded-lg border border-slate-300 px-3 py-2"/>
      </label>
      <button className="hr-button">{t('Search')}</button>
      {query && <Link className="hr-link py-2" href="/staff/help">Clear search</Link>}
    </form>
    {!guides.length && <p className="hr-panel">No guides matched your search. Try a topic such as training, onboarding or surveys.</p>}
    <div className="space-y-3">
      {guides.map((guide) => <details key={guide.title} className="hr-panel" open={query ? true : undefined}>
        <summary className="cursor-pointer font-semibold text-violet-950">{guide.title}</summary>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-700">
          {guide.steps.map((step) => <li key={step}>{step}</li>)}
        </ol>
        <Link className="hr-link mt-3 inline-block text-sm" href={guide.destination.href}>Open {t(guide.destination.label)}</Link>
      </details>)}
    </div>
  </StaffInputShell>;
}

