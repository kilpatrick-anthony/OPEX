import { getCompany } from '@/lib/companyServer';
import { formatHrDate, getHrLocale, getHrText } from '@/lib/hrLocaleServer';
import { redirect } from 'next/navigation';
import { dublinDate } from '@/lib/hrTypes';
import { minimumCultureResponses } from '@/lib/peopleDevelopment';
import { StaffInputShell } from '@/app/staff/shell';
import { developmentDatabase, getDevelopmentActor } from '@/lib/peopleDevelopmentDb';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: 'You Said, We Did' + ' | ' + company.name };
}

export default async function StaffCultureUpdates() {
  const locale = getHrLocale();
  const t = getHrText(locale);
  const ctx = await getDevelopmentActor();
  if (!ctx?.eligible) redirect('/staff/culture');
  const sql = await developmentDatabase();
  const rows = await sql`
    SELECT s.id,s.title,u.published,to_char(u.published_at AT TIME ZONE 'Europe/Dublin','YYYY-MM-DD') AS day
    FROM hr_culture_staff_updates u JOIN hr_culture_surveys s ON s.id=u.survey_id
    WHERE u.published IS NOT NULL AND s.published AND (s.closed OR s.closes<${dublinDate()}::date)
      AND (SELECT count(*) FROM hr_culture_responses r WHERE r.survey_id=s.id)>=${minimumCultureResponses}
    ORDER BY u.published_at DESC,s.id DESC
  `;
  return <StaffInputShell title="You Said, We Did" description="What we heard in workplace surveys and what we’re changing.">
    {!rows.length && <p className="hr-panel">{t('There are no published updates yet.')}</p>}
    {rows.map((row) => <article key={row.id} className="hr-panel">
      <h2 className="text-xl font-semibold">{row.title}</h2><p className="mt-1 text-sm text-slate-600">{t('Updated {date}', {date:formatHrDate(locale, row.day)})}</p>
      {[['You said',row.published.heard],['We’re doing',row.published.planned],['We did',row.published.done]]
        .filter(([,body]) => Boolean(body)).map(([label,body]) => <section key={label} className="mt-4 border-t border-slate-100 pt-3">
          <h3 className="font-semibold text-violet-950">{t(label)}</h3>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm">{body}</p>
        </section>)}
    </article>)}
  </StaffInputShell>;
}

