import { getCompany } from '@/lib/companyServer';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { developmentDatabase, getDevelopmentActor } from '@/lib/peopleDevelopmentDb';
import { dublinDate } from '@/lib/hrTypes';
import { SurveyFields } from './surveyFields';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: 'Manage Workplace Surveys' + ' | ' + company.name };
}

export default async function ManageSurveys({ searchParams }: { searchParams: { result?: string } }) {
  const ctx = await getDevelopmentActor();
  if (!ctx?.editor) redirect('/staff/culture');
  const sql = await developmentDatabase();
  const today = dublinDate();
  const rows = await sql`SELECT id,title,opens::text,closes::text,published,closed FROM hr_culture_surveys ORDER BY id DESC`;
  return <StaffInputShell title="Manage workplace surveys" description="Build a draft, set its dates and review the report when it closes.">
    <nav className="flex flex-wrap gap-4 text-sm">
      <Link href="/staff/culture" className="hr-link">Staff survey page</Link>
      <Link href="/staff/culture/manage/question-bank" className="hr-link">Culture survey question bank</Link>
    </nav>
    {searchParams.result==='error' && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">Check the dates, title and question format.</p>}
    <section className="hr-panel"><h2 className="text-xl font-semibold">Surveys</h2>
      {!rows.length && <p className="mt-2 text-sm text-slate-600">No surveys have been created.</p>}
      <ul className="mt-2 divide-y divide-slate-100">{rows.map(s=><li className="flex flex-wrap justify-between gap-2 py-3" key={s.id}>
        <Link className="hr-link" href={`/staff/culture/manage/${s.id}`}>{s.title}</Link>
        <span className="text-sm text-slate-600">{!s.published?'Draft':s.closed||s.closes<today?'Closed':s.opens>today?'Scheduled':'Open'} · {s.opens} to {s.closes}</span>
      </li>)}</ul>
    </section>
    <section className="hr-panel"><details open={searchParams.result==='error'}><summary className="cursor-pointer font-semibold text-violet-800">Create a culture survey</summary><SurveyFields /></details></section>
  </StaffInputShell>;
}

