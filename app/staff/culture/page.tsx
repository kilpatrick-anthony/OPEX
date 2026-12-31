import { getCompany } from '@/lib/companyServer';
import { formatHrDate, getHrLocale, getHrText } from '@/lib/hrLocaleServer';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { developmentDatabase, getDevelopmentActor } from '@/lib/peopleDevelopmentDb';
import { dublinDate } from '@/lib/hrTypes';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: 'Workplace Culture Surveys' + ' | ' + company.name };
}

export default async function CultureSurveys() {
  const locale = getHrLocale();
  const t = getHrText(locale);
  const ctx = await getDevelopmentActor();
  if (!ctx) redirect('/login');
  const sql = await developmentDatabase();
  const today = dublinDate();
  const surveys = ctx.eligible ? await sql`SELECT s.id,s.title,s.intro,s.closes::text AS closes, p.account_id IS NOT NULL AS completed
    FROM hr_culture_surveys s LEFT JOIN hr_culture_participation p ON p.survey_id=s.id AND p.account_id=${ctx.user.id}
    WHERE s.published AND NOT s.closed AND ${today}::date BETWEEN s.opens AND s.closes ORDER BY s.closes` : [];
  return <StaffInputShell title="Workplace Surveys" description="Share your experience and help improve working life at {company}.">
    <nav className="flex flex-wrap gap-4 text-sm"><Link className="hr-link" href="/staff/my-week">{t('My Week')}</Link>
      {ctx.eligible && <Link className="hr-link" href="/staff/culture/updates">{t('You Said, We Did')}</Link>}
      {ctx.editor && <Link className="hr-link" href="/staff/culture/manage">{t('Manage Surveys & Reports')}</Link>}</nav>
    {!ctx.eligible ? <p className="hr-panel">{t('Use your personal staff sign-in to complete a survey.')}</p> :
      !surveys.length && <p className="hr-panel">{t('There are no open surveys right now.')}</p>}
    {surveys.map(s=><section className="hr-panel" key={s.id}>
      <h2 className="text-xl font-semibold">{s.title}</h2><p className="my-2 text-sm text-slate-600">{t('Closes {date}', {date:formatHrDate(locale, s.closes)})}</p>
      {s.intro && <p className="mb-3 whitespace-pre-wrap text-sm">{t(s.intro)}</p>}
      {s.completed ? <p className="text-sm text-green-800">{t('Response submitted')}</p> : <Link className="hr-button" href={`/staff/culture/${s.id}`}>{t('Take survey')}</Link>}
    </section>)}
  </StaffInputShell>;
}

