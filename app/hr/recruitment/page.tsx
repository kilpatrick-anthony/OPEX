import { getCompany } from '@/lib/companyServer';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { randomUUID } from 'crypto';
import { StaffInputShell } from '@/app/staff/shell';
import { getHrActor } from '@/lib/hrAccess';
import { recruitmentDb, type Posting } from '@/lib/hrRecruitment';
import { dublinDate } from '@/lib/hrTypes';
import { Editor } from './editor';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: 'Recruitment | ' + company.name };
}

const tabs = { published: 'Open roles', draft: 'Drafts', template: 'Job descriptions', closed: 'Closed' };
const home = '/hr/recruitment';

export default async function Recruitment({ searchParams: q }: {
  searchParams: { view?: string; edit?: string; copy?: string; create?: string };
}) {
  const actor = await getHrActor();
  if (!actor?.isDirector) redirect('/portal');
  const sql = await recruitmentDb();
  const jobs = await sql`SELECT *, closing::text FROM hr_vacancies ORDER BY updated_at DESC` as Posting[];
  const today = dublinDate();
  const status = (job: Posting) => job.state === 'published' && job.closing && job.closing < today ? 'closed' : job.state;
  const source = jobs.find(job => job.id === (q.copy || q.edit));
  if ((q.copy || q.edit) && !source) notFound();
  if (source || q.create) {
    const template = source ? !q.copy && source.state === 'template' : q.create === 'template';
    const id = source && !q.copy ? source.id : randomUUID();
    return <StaffInputShell title={template ? 'Job description' : q.edit ? 'Edit vacancy' : 'New vacancy'}
      description={template ? 'Save a reusable description for future vacancies.' : 'Published roles appear on the public job board through the closing date.'}>
      <Editor key={id} posting={source} template={template} copy={Boolean(q.copy)} id={id}/>
    </StaffInputShell>;
  }
  const view = Object.keys(tabs).find(key => key === q.view) ?? 'published';
  const visible = jobs.filter(job => status(job) === view);
  const base = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL;
  const board = base && new URL('/careers', base).href;
  return <StaffInputShell title="Recruitment" description="Manage job descriptions and vacancies for your company.">
    <div className="flex flex-wrap items-center gap-4 text-sm">
      <Link className="hr-button" href={home + '?create=job'}>New vacancy</Link>
      <Link className="hr-link" href={home + '?create=template'}>New description</Link>
      <Link className="hr-link" href={home + '/applicants'}>Applicants</Link>
      <a className="hr-link sm:ml-auto" target="_blank" rel="noopener" href="/careers">View public board ↗</a>
    </div>
    <nav aria-label="Recruitment" className="flex flex-wrap gap-2">
      {Object.entries(tabs).map(([key,label]) => <Link key={key} href={home + '?view=' + key}
        aria-current={key === view ? 'page' : undefined}
        className="rounded-full bg-white px-4 py-2 text-sm font-medium text-violet-950 aria-[current=page]:bg-violet-950 aria-[current=page]:text-white">
        {label} ({jobs.filter(job => status(job) === key).length})
      </Link>)}
    </nav>
    {!visible.length && <p className="hr-panel text-slate-600">No entries in this section yet.</p>}
    {visible.map(job => <article key={job.id} className="hr-panel space-y-3 [overflow-wrap:anywhere]">
      <h2 className="text-xl font-semibold text-violet-950">{job.title}</h2>
      <p>{[job.location, job.employer, job.terms].filter(Boolean).join(' · ')}</p>
      {job.closing && <p className="text-sm">Closing date {job.closing.split('-').reverse().join('/')}</p>}
      <div className="flex flex-wrap gap-4 text-sm">
        <Link className="hr-link" href={home + '?edit=' + job.id}>{view === 'published' ? 'Edit or close' : 'Edit'}</Link>
        <Link className="hr-link" href={home + '?copy=' + job.id}>Use for new vacancy</Link>
        {view !== 'template' && <Link className="hr-link" href={home + '/applicants?job=' + job.id}>Applicants</Link>}
        {view === 'published' && <a className="hr-link" href={'/careers?job=' + job.id} target="_blank" rel="noopener">View public advert ↗</a>}
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-semibold">Preview and copy text</summary>
        <textarea readOnly aria-label="Advert text" rows={8} className="mt-3 w-full rounded-lg border p-3 text-sm"
          value={[job.title, job.location, job.employer, job.terms, job.description, job.closing && 'Apply by ' + job.closing, job.apply_url].filter(Boolean).join('\n\n')}/>
        {view !== 'template' && <a href="https://ie.indeed.com/hire" className="hr-link text-sm" target="_blank" rel="noopener">Post manually on Indeed Ireland ↗</a>}
      </details>
    </article>)}
    <details className="hr-panel text-sm">
      <summary className="cursor-pointer font-semibold">Connect the board to your website</summary>
      {board ? <><p className="my-3">Add this HTML once to your careers page. Published roles will then appear automatically.</p>
      <textarea className="w-full rounded-lg border p-3" readOnly rows={4} aria-label="Careers embed code"
        value={`<iframe title="Current vacancies" src="${board}?embed=1" style="border:0;width:100%;height:650px"></iframe>`}/></> : <p>Set the public portal URL to generate the embed code.</p>}
    </details>
  </StaffInputShell>;
}
