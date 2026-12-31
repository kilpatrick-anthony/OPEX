import { staffPrompt } from '@/lib/staffBrand';
import { getCompany } from '@/lib/companyServer';
import { formatHrDate, getHrLocale, getHrText } from '@/lib/hrLocaleServer';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { developmentDatabase, formId, getDevelopmentActor } from '@/lib/peopleDevelopmentDb';
import { dublinDate } from '@/lib/hrTypes';
import { agreementLabels, minimumCultureResponses } from '@/lib/peopleDevelopment';
import { submitCultureSurvey } from '../actions';

export const dynamic = 'force-dynamic';

export default async function SurveyPage({ params, searchParams }: { params:{id:string}; searchParams:{result?:string} }) {
  const { company } = await getCompany();
  const locale = getHrLocale();
  const t = getHrText(locale);
  const ctx = await getDevelopmentActor();
  if (!ctx) redirect('/login');
  if (!ctx.eligible) redirect('/staff/culture');
  const id = formId(params.id);
  if (!id) notFound();
  const sql = await developmentDatabase();
  const [survey] = await sql`SELECT s.id,s.title,s.intro,s.questions,s.prompts,s.closes::text AS closes,
    p.account_id IS NOT NULL AS completed,
    (NOT s.closed AND ${dublinDate()}::date BETWEEN s.opens AND s.closes) AS open
    FROM hr_culture_surveys s LEFT JOIN hr_culture_participation p ON p.survey_id=s.id AND p.account_id=${ctx.user.id}
    WHERE s.id=${id} AND s.published AND (s.opens <= ${dublinDate()}::date OR ${ctx.editor})`;
  if (!survey) notFound();
  const questions = survey.questions as [string,string][];
  const prompts = survey.prompts as string[];
  return <StaffInputShell title={survey.title} customTitle description={t('Survey closes {date} (Ireland time).', {date:formatHrDate(locale, survey.closes)})}>
    <Link href="/staff/culture" className="hr-link text-sm">{t('Workplace Surveys')}</Link>
    {survey.completed ? <p className="hr-panel" role="status">{t('Thanks. Your anonymous response has been submitted.')}</p> :
      !survey.open ? <p className="hr-panel">{t('This survey is closed.')}</p> :
      <>
        <section className="hr-panel text-sm leading-6">
          {survey.intro && <p className="mb-3 whitespace-pre-wrap">{staffPrompt(survey.intro, company.name, t)}</p>}
          <p>{t('Sign-in limits each personal account to one response. Your answers are stored separately from your account, without your name, store or a submission time.')}</p>
          <p className="mt-2">{t('Leadership sees combined results after the survey closes and at least {min} people have responded. Please leave names and identifying details out of comments. The website infrastructure may record connection information.', {min:minimumCultureResponses})}</p>
        </section>
        {searchParams.result==='error' && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{t('Check that you have answered all ratings, including at least one rating other than Not applicable.')}</p>}
        <form action={submitCultureSurvey} className="space-y-4">
          <input type="hidden" name="survey" value={survey.id}/>
          <section className="hr-panel space-y-4"><h2 className="text-xl font-semibold">{t('Your experience')}</h2>
            {questions.map(([theme,question],i)=><fieldset key={i} className="border-t border-slate-100 pt-2">
              <legend className="px-1 text-sm font-medium">{staffPrompt(question, company.name, t)}</legend><p className="mt-1 text-xs text-slate-600">{t(theme)}</p>
              <div className="mt-2 flex flex-wrap gap-3 text-sm">{[...agreementLabels,'Not applicable'].map((label,j)=>
                <label key={label} className="flex items-center gap-1"><input type="radio" name={`rating-${i}`} value={j===5 ? 0 : j+1} required />{t(label)}</label>)}</div>
            </fieldset>)}
          </section>
          <section className="hr-panel space-y-3"><h2 className="text-xl font-semibold">{t('Priorities and suggestions')}</h2>
            <label className="grid gap-1 text-sm">{t('Which area should {company} improve first? (optional)', {company: company.name})}
              <select name="priority" className="rounded-lg border border-slate-300 p-2"><option value="">{t('No preference')}</option>{[...new Set(questions.map(q=>q[0]))].map(theme=><option key={theme} value={theme}>{t(theme)}</option>)}</select>
            </label>
            {prompts.map((prompt,i)=><label key={i} className="grid gap-1 text-sm">{t(prompt)} ({t('Optional')})<textarea name={`comment-${i}`} className="rounded-lg border border-slate-300 p-2" maxLength={1500} rows={3}/></label>)}
          </section>
          <button className="hr-button">{t('Submit anonymous response')}</button>
        </form>
      </>}
  </StaffInputShell>;
}

