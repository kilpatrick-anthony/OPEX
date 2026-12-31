import { getCompany } from '@/lib/companyServer';
import { publicVacancies } from '@/lib/hrRecruitment';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: 'Careers | ' + company.name };
}

export default async function Careers({ searchParams }: { searchParams: { embed?: string; job?: string } }) {
  const { company } = await getCompany();
  const roles = await publicVacancies();
  const embedded = searchParams.embed === '1';
  const visible = searchParams.job ? roles.filter(role => role.id === searchParams.job) : roles;
  return <main className="min-h-screen bg-white px-4 py-6 text-slate-800">
    <div className="mx-auto max-w-3xl space-y-5">
      {!embedded && <div className="brand-bar rounded-xl p-4 font-bold">{company.website ? <a href={company.website === 'https://oakberry.ie' ? company.website + '/careers' : company.website}>{company.name}</a> : company.name}</div>}
      <h1 className="text-3xl font-semibold tracking-tight text-violet-950">Open positions</h1>
      {!visible.length && <p>{searchParams.job ? 'This position is unavailable.' : 'No positions currently available.'}</p>}
      {visible.map(role => <article key={role.id} className="space-y-3 rounded-xl border border-violet-200 p-5 [overflow-wrap:anywhere]">
        <h2 className="text-xl font-semibold text-violet-950">{role.title}</h2>
        <p className="font-medium">{role.location} · {role.employer}</p>
        {role.terms && <p>{role.terms}</p>}
        {role.closing && <p className="text-sm">Apply by {role.closing.split('-').reverse().join('/')}</p>}
        <details open={Boolean(searchParams.job)}>
          <summary className="cursor-pointer font-semibold text-violet-900">Job description</summary>
          <p className="mt-4 whitespace-pre-wrap leading-7">{role.description}</p>
        </details>
        <a href={role.apply_url || '/careers/apply?job=' + role.id} target="_blank" rel="noopener noreferrer" className="inline-block rounded-full brand-bar px-5 py-3 font-semibold text-white">Apply now</a>
      </article>)}
      {searchParams.job && <a className="block text-violet-900 underline" href="/careers">All vacancies</a>}
    </div>
  </main>;
}

