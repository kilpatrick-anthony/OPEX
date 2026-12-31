import { getCompany } from '@/lib/companyServer';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { developmentDatabase, formId, getDevelopmentActor } from '@/lib/peopleDevelopmentDb';
import { agreementLabels, followUpStatuses, minimumCultureResponses } from '@/lib/peopleDevelopment';
import { dublinDate } from '@/lib/hrTypes';
import { changeSurveyState, saveSurveyFollowUp } from '../../actions';
import { SurveyFields } from '../surveyFields';
import { saveStaffCultureUpdate } from '../../updates/actions';
import { PrintReport } from './printReport';
import './report.css';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: 'Culture Survey Report' + ' | ' + company.name };
}

type Survey = { id:number; title:string; intro:string; opens:string; closes:string; published:boolean; closed:boolean; questions:[string,string][]; prompts:string[]; summary:string };
type Action = { id: number; title: string; due: string; owner: number; owner_name: string; status: keyof typeof followUpStatuses; update_note: string };
type Owner = { id:number; name:string };

function FollowUpForm({ survey, owners, action }: { survey:number; owners:Owner[]; action?:Action }) {
  return <form action={saveSurveyFollowUp} className="hr-form report-controls">
    <input type="hidden" name="survey" value={survey}/>
    {action && <input type="hidden" name="action" value={action.id}/>}
    <label>Action<input name="title" required maxLength={160} defaultValue={action?.title}/></label>
    <label>Owner<select name="owner" defaultValue={action?.owner ?? ''} required><option value="" disabled>Choose an owner</option>{owners.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
    <label>Due date<input name="due" type="date" defaultValue={action?.due} required/></label>
    <label>Status<select name="status" defaultValue={action?.status ?? 'open'}>{Object.entries(followUpStatuses).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
    <label className="sm:col-span-2">Progress and evidence<textarea name="update" rows={2} maxLength={2500} defaultValue={action?.update_note}/></label>
    <div><button className="hr-button">{action ? 'Save action' : 'Add action'}</button></div>
  </form>;
}

export default async function SurveyReport({ params, searchParams }: { params:{id:string}; searchParams:{result?:string} }) {
  const ctx = await getDevelopmentActor();
  if (!ctx?.editor) redirect('/staff/culture');
  const id = formId(params.id);
  if (!id) notFound();
  const sql = await developmentDatabase();
  const [survey] = await sql`SELECT id,title,intro,opens::text,closes::text,published,closed,questions,prompts,summary
    FROM hr_culture_surveys WHERE id=${id}` as Survey[];
  if (!survey) notFound();
  const today = dublinDate();
  const stage = !survey.published ? 'Draft' : survey.closed || survey.closes < today ? 'Closed' : survey.opens > today ? 'Scheduled' : 'Open';
  const [{ n }] = stage === 'Closed' ? await sql`SELECT count(*)::integer AS n FROM hr_culture_responses WHERE survey_id=${id}` : [{ n: 0 }];
  const visible = stage === 'Closed' && n >= minimumCultureResponses;
  const [ratings, priorities, comments, actions, owners, updates] = visible ? await Promise.all([
    sql`SELECT item.idx::integer-1 AS question, item.value::integer AS rating, count(*)::integer AS count
      FROM hr_culture_responses r CROSS JOIN LATERAL jsonb_array_elements_text(r.ratings->'values') WITH ORDINALITY AS item(value,idx)
      WHERE r.survey_id=${id} AND item.value <> '0' GROUP BY item.idx,item.value ORDER BY item.idx,item.value`,
    sql`SELECT ratings->>'priority' AS topic,count(*)::integer AS count FROM hr_culture_responses
      WHERE survey_id=${id} AND ratings->>'priority'<>'' GROUP BY topic ORDER BY count DESC,topic`,
    sql`WITH responses AS (
      SELECT item.idx::integer-1 AS question, item.value AS comment
      FROM hr_culture_responses r CROSS JOIN LATERAL jsonb_array_elements_text(r.comments) WITH ORDINALITY AS item(value,idx)
      WHERE r.survey_id=${id} AND trim(item.value)<>''
    ) SELECT question,array_agg(comment ORDER BY comment) AS notes FROM responses
      GROUP BY question HAVING count(*)>=${minimumCultureResponses} ORDER BY question`,
    sql`SELECT a.id,a.title,a.due::text,a.status,a.update_note,a.owner,u.name AS owner_name FROM hr_culture_actions a JOIN users u ON a.owner=u.id WHERE a.survey_id=${id} ORDER BY a.status='complete',a.due,a.id`,
    sql`SELECT id,name FROM users WHERE isactive AND role IN ('director','super_admin') ORDER BY name`,
    sql`SELECT draft,published_at FROM hr_culture_staff_updates WHERE survey_id=${id}`,

  ]) : [[],[],[],[],[],[]];
  const staffUpdate = updates[0];
  const questions = survey.questions as [string,string][];
  const prompts = survey.prompts as string[];
  const summarized = questions.map(([theme,title],i)=>{
    const rows = ratings.filter(r=>r.question===i);
    const total = rows.reduce((sum,r)=>sum+Number(r.count),0);
    const favourable = rows.filter(r=>r.rating>=4).reduce((sum,r)=>sum+Number(r.count),0);
    return { theme,title,rows,total,favourable, percent:total?Math.round(favourable*100/total):0 };
  });
  const themes = [...new Set(questions.map(q=>q[0]))].map(title=>{
    const included = summarized.filter(q=>q.theme===title && q.total>=minimumCultureResponses);
    const base = included.reduce((sum,q)=>sum+q.total,0);
    return {title,percent:base ? Math.round(100*included.reduce((sum,q)=>sum+q.favourable,0)/base) : null};
  });
  const rankedThemes = themes.flatMap(theme => theme.percent === null ? [] : [{ title: theme.title, percent: theme.percent }])
    .sort((a,b)=>b.percent-a.percent || a.title.localeCompare(b.title));
  const highest = rankedThemes[0];
  const lowest = rankedThemes.at(-1);
  return <StaffInputShell title={survey.title} customTitle description={`${stage} · ${survey.opens} to ${survey.closes}`}>
    <div className="culture-report space-y-5">
      <nav className="report-controls flex flex-wrap items-center gap-4 text-sm">
        <Link href="/staff/culture/manage" className="hr-link">All surveys</Link>
        {stage==='Draft' && <Link href="/staff/culture/manage/question-bank" className="hr-link">Culture survey question bank</Link>}
        {stage==='Open' && <Link href={`/staff/culture/${id}`} className="hr-link">Staff survey link</Link>}
        {visible && <PrintReport/>}
      </nav>
      {searchParams.result && <p role="status" className="report-controls rounded-lg bg-white p-3 text-sm">{searchParams.result==='saved'?'Changes saved.':'The change could not be saved.'}</p>}
      {stage==='Draft' && <section className="hr-panel"><h2 className="text-xl font-semibold">Survey draft</h2>
        <SurveyFields survey={survey}/>
        <form action={changeSurveyState} className="mt-3"><input type="hidden" name="survey" value={id}/>
          <p className="mb-2 text-sm text-slate-600">Publishing locks the questions and opens the survey on the first day you selected.</p>
          <button name="intent" value="publish" className="hr-button">Publish survey</button>
        </form></section>}
      {stage==='Open' && <section className="hr-panel"><h2 className="text-xl font-semibold">Collecting responses</h2>
        <p className="my-2 text-sm text-slate-600">Results are released after close, provided at least {minimumCultureResponses} people respond.</p>
        <form action={changeSurveyState}><input type="hidden" name="survey" value={id}/><button name="intent" value="close" className="hr-link text-sm">Close survey now</button></form></section>}
      {stage==='Scheduled' && <p className="hr-panel">This survey will open on {survey.opens}.</p>}
      {stage==='Closed' && !visible && <p className="hr-panel">Results are hidden because fewer than {minimumCultureResponses} people responded.</p>}
      {visible && <>
        <section className="hr-panel">
          <h2 className="text-xl font-semibold">The headlines</h2>
          <p className="mt-2 font-semibold">{n} anonymous responses</p>
          <p className="mt-1 text-sm text-slate-600">Favourable means Agree or Strongly agree. Not applicable is excluded. Topics average all eligible ratings in that topic.</p>
          {highest && lowest && highest.percent !== lowest.percent && <p className="mt-3 text-sm">
            <strong>Highest favourable score</strong> {highest.title} ({highest.percent}%) · <strong>Lowest</strong> {lowest.title} ({lowest.percent}%)
          </p>}
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">{themes.map(t=><li key={t.title} className="report-accent rounded-xl bg-violet-50 p-3">
            <div className="flex justify-between gap-2 text-sm font-medium"><span>{t.title}</span><span>{t.percent===null?'Insufficient responses':`${t.percent}%`}</span></div>
            {t.percent!==null && <progress className="mt-2 h-2 w-full accent-violet-700" aria-label={`Favourable ratings for ${t.title}`} max={100} value={t.percent}/>}
          </li>)}</ul>
          {priorities.length>0 && <div className="mt-4"><h3 className="font-semibold">Priority votes</h3><ul className="mt-2 space-y-1 text-sm">{priorities.map(p=><li key={p.topic}>{p.topic} · {p.count}</li>)}</ul></div>}
        </section>
        <section className="report-section space-y-2"><h2 className="text-xl font-semibold">The data</h2>
          {summarized.map((q,i)=><div className="hr-panel" key={i}><p className="text-xs text-slate-600">{q.theme}</p><h3 className="font-semibold">{q.title}</h3>
            {q.total>=minimumCultureResponses ? <><p className="my-2 text-sm font-medium">{q.percent}% favourable · {q.total} ratings</p>
              <dl className="grid gap-1 text-xs sm:grid-cols-5">{agreementLabels.map((label,j)=><div className="rounded p-1" key={label}><dt>{label}</dt><dd className="font-semibold">{q.rows.find(r=>r.rating===j+1)?.count ?? 0}</dd></div>)}</dl></> :
              <p className="mt-2 text-sm text-slate-600">Insufficient responses to show this question.</p>}
          </div>)}
        </section>
        <section className="hr-panel report-controls"><h2 className="text-xl font-semibold">Open-ended responses</h2>
          <p className="mt-1 text-sm text-slate-600">Comments are grouped by prompt. Prompts with fewer than {minimumCultureResponses} written responses are hidden. Review and summarise themes before sharing.</p>
          {comments.map(c=><details key={c.question} className="mt-3"><summary className="cursor-pointer font-semibold">{prompts[c.question]}</summary>
            <ul className="mt-2 divide-y divide-slate-100">{(c.notes as string[]).map((text,i)=><li key={i} className="whitespace-pre-wrap break-words py-2 text-sm">{text}</li>)}</ul>
          </details>)}
        </section>
        <section className="hr-panel report-section"><h2 className="text-xl font-semibold">Findings</h2>
          {survey.summary && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{survey.summary}</p>}
          <form action={saveSurveyFollowUp} className="hr-form report-controls"><input type="hidden" name="survey" value={id}/>
            <label className="sm:col-span-2">Summarise strengths, concerns and comment themes<textarea name="summary" rows={6} maxLength={5000} defaultValue={survey.summary}/></label>
            <div><button name="intent" value="summary" className="hr-button">Save findings</button></div>
          </form>
        </section>
        <section id="staff-update" className="hr-panel report-controls scroll-mt-24">
          <div className="flex flex-wrap justify-between gap-2"><h2 className="text-xl font-semibold">You Said, We Did</h2>
            <Link href="/staff/culture/updates" className="hr-link text-sm">Staff updates</Link></div>
          <p className="mt-2 text-sm text-slate-600">
            Write an anonymised staff summary in your own words. Saving a draft keeps the current staff update as it is.
            {staffUpdate?.published_at ? ' An update is published.' : ' This survey has no published staff update.'}
          </p>
          <form action={saveStaffCultureUpdate} className="hr-form">
            <input type="hidden" name="survey" value={id}/>
            <label className="sm:col-span-2">You said<textarea name="heard" rows={3} maxLength={2000} defaultValue={staffUpdate?.draft.heard}/></label>
            <label className="sm:col-span-2">We’re doing<textarea name="planned" rows={3} maxLength={2000} defaultValue={staffUpdate?.draft.planned}/></label>
            <label className="sm:col-span-2">We did<textarea name="done" rows={3} maxLength={2000} defaultValue={staffUpdate?.draft.done}/></label>
            <label className="hr-check sm:col-span-2"><input type="checkbox" name="reviewed" value="yes"/>
              I’ve checked this for names, identifying details and verbatim comments before sharing with staff.</label>
            <div className="flex flex-wrap gap-3 sm:col-span-2">
              <button name="intent" value="save" className="hr-button">Save draft update</button>
              <button name="intent" value="publish" className="hr-button">Publish staff update</button>
            </div>
          </form>
          {staffUpdate?.published_at && <form action={saveStaffCultureUpdate} className="mt-3">
            <input type="hidden" name="survey" value={id}/>
            <button name="intent" value="withdraw" className="hr-link text-sm">Withdraw staff update</button>
          </form>}
        </section>
        <section className="space-y-3"><h2 className="text-xl font-semibold">Next steps</h2>
          {actions.map(a=><div key={a.id} className="hr-panel"><h3 className="font-semibold">{a.title}</h3>
            <p className="mt-1 text-sm text-slate-600">{a.owner_name} · Due {a.due} · {followUpStatuses[a.status as keyof typeof followUpStatuses]}</p>
            {a.update_note && <p className="mt-1 whitespace-pre-wrap text-sm">{a.update_note}</p>}
            <details className="mt-3 report-controls"><summary className="cursor-pointer font-medium">Edit action</summary><FollowUpForm survey={id} owners={owners as Owner[]} action={a as Action}/></details>
          </div>)}
          <details className="hr-panel report-controls"><summary className="cursor-pointer font-semibold text-violet-800">Add a follow-up action</summary><FollowUpForm survey={id} owners={owners as Owner[]}/></details>
        </section>
      </>}
    </div>
  </StaffInputShell>;
}

