import { getCompany } from '@/lib/companyServer';
import { formatHrDate, getHrLocale, getHrText } from '@/lib/hrLocaleServer';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { developmentDatabase, getDevelopmentActor } from '@/lib/peopleDevelopmentDb';
import { listDocumentIssues } from '@/lib/hrDocumentDb';
import { getMyPulse } from '@/lib/hrPulseDb';
import { PulseCard } from '@/app/hr/pulse/pulseCard';
import { dublinDate } from '@/lib/hrTypes';
import { listHrRecords, getHrPerson } from '@/lib/hrAccess';
import { lessonArchive } from '@/lib/shiftPlanServer';
import { submitOnboardingQuiz, updateShiftTask } from '@/app/hr/skills/actions';
import { acknowledgeNotice, archiveNotice, publishNotice } from './actions';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: 'My Week' + ' | ' + company.name };
}

export default async function MyWeek({ searchParams }: { searchParams: { result?: string; task?: string } }) {
  const { company } = await getCompany();
  const locale = getHrLocale();
  const t = getHrText(locale);
  const ctx = await getDevelopmentActor();
  if (!ctx) redirect('/login');
  const sql = await developmentDatabase();
  const person = ctx.hr?.personId ? await getHrPerson(ctx.hr, ctx.hr.personId) : undefined;
  const [tasks, notices, stores, surveys, records, pulse] = await Promise.all([
    person ? sql`SELECT t.id,t.shift,t.title,t.status,t.lesson_key,t.quiz_passed_at,s.name AS location
      FROM hr_shift_tasks t LEFT JOIN stores s ON s.id=t.store_id WHERE t.person_id=${person.id}
      ORDER BY t.status='complete',t.shift,t.id` : [],
    sql`
      SELECT n.*, s.name AS store, r.user_id IS NOT NULL AS acknowledged
      FROM hr_notices n LEFT JOIN stores s ON s.id = n.store_id
      LEFT JOIN hr_notice_receipts r ON r.notice_id = n.id AND r.user_id = ${ctx.user.id}
      WHERE NOT n.archived AND (${ctx.editor} OR (
        (n.store_id IS NULL OR n.store_id = ANY(${ctx.locations}::integer[])) AND (n.audience = 'all' OR n.audience = ${ctx.leader ? 'leads' : 'team'})
      ))
      ORDER BY n.requires_ack AND r.user_id IS NULL DESC, n.published_at DESC LIMIT 50
    `,
    ctx.editor ? sql`SELECT id, name FROM stores WHERE isactive ORDER BY name` : [],
    ctx.eligible ? sql`SELECT s.id, s.title, s.closes::text FROM hr_culture_surveys s
      WHERE s.published AND NOT s.closed AND ${dublinDate()}::date BETWEEN s.opens AND s.closes
        AND NOT EXISTS (SELECT 1 FROM hr_culture_participation p WHERE p.survey_id = s.id AND p.account_id = ${ctx.user.id})
      ORDER BY s.closes` : [],
    ctx.hr && person ? listHrRecords({...ctx.hr, isDirector:false, stores:[]}, [person]) : [],
    getMyPulse(ctx.hr),
  ]);
  const lessons=await lessonArchive(tasks.map(task=>task.lesson_key).filter(Boolean));
  const pendingDocuments = ctx.hr && person ? (await listDocumentIssues({...ctx.hr, isDirector:false, stores:[]})).filter(doc => doc.status === 'issued') : [];
  const active = records.filter(record => record.employee_visible && ['training','probation','review','goal'].includes(record.kind) &&
    !['complete','exempt','draft','published'].includes(record.status));
  return (
    <StaffInputShell title="My Week" description="Your next steps, store updates and shift guides.">
      <nav className="flex flex-wrap gap-4 text-sm">
        {person && <Link href="/hr/roster" className="hr-link">{t('Roster & time clock')}</Link>}
        {person && <Link href="/hr" className="hr-link">{t('My HR overview')}</Link>}
        <Link href="/staff/ideas" className="hr-link">{company.ideas}</Link>
      </nav>
      {searchParams.result && <p role="status" className="rounded-xl bg-white p-3 text-sm">{t(({ saved: 'Changes saved.', 'quiz-retry': 'Try again after reviewing the lesson.', 'quiz-passed': 'Knowledge check passed. Practise with your trainer, then request sign-off.' }[searchParams.result] ?? 'The change could not be saved.'))}</p>}
      <div className="grid grid-cols-3 gap-2">
        {[
          {label:t('Shift tasks'), count:tasks.filter(task => task.status !== 'complete').length, target:'#task-' + tasks.find(task => task.status !== 'complete')?.id},
          {label:t('HR items'), count:active.length, target:'#records'},
          {label:t('Surveys open'), count:surveys.length, target:'#surveys'},
        ].map(({label,count,target}) => {
          const content = <><span className="text-sm text-slate-600">{label}</span>
            <strong className="mt-1 block text-2xl tabular-nums">{count}</strong></>;
          return count ? <a key={target} className="workspace-card p-3" href={target}>{content}</a>
            : <div key={target} className="workspace-card p-3">{content}</div>;
        })}
      </div>
      <PulseCard pulse={pulse}/>
      {pendingDocuments.length > 0 && <section className="hr-panel"><h2 className="text-lg font-semibold">Documents awaiting your signature</h2><ul className="mt-2 space-y-2">{pendingDocuments.map(doc => <li key={doc.id}><Link className="hr-link" href={`/hr/documents?issue=${doc.id}#issue-${doc.id}`}>{doc.title}</Link></li>)}</ul></section>}
      {(surveys.length > 0 || tasks.length > 0 || active.length > 0) && <section className="hr-panel">
        <h2 className="text-xl font-semibold">{t('Your next steps')}</h2>
        <ul className="mt-2 divide-y divide-slate-100">
          {surveys.map((s,index) => <li id={index === 0 ? "surveys" : undefined} className="scroll-mt-32 py-3" key={`survey-${s.id}`}><Link className="hr-link" href={`/staff/culture/${s.id}`}>{s.title}</Link><span className="ml-3 text-sm text-slate-600">{t('Closes {date}', {date:formatHrDate(locale, s.closes)})}</span></li>)}
          {tasks.map(task => {
            const lesson = task.lesson_key ? lessons.get(task.lesson_key) : undefined;
            return <li className="scroll-mt-32 py-3" id={`task-${task.id}`} key={`task-${task.id}`}>
              <p className="font-medium">{task.shift ? `${t('Shift {n}', {n:task.shift})} · ` : ''}{task.shift ? t(task.title) : task.title}</p>
              <p className="text-sm text-slate-600">{t(task.status === 'ready' ? 'Awaiting sign-off' : task.status === 'complete' ? 'Signed off' : 'To do')}{task.shift && task.location && ` · ${task.location}`}</p>
              {task.status === 'open' && lesson && !task.quiz_passed_at &&
                <details className="mt-2" open={searchParams.result === 'quiz-retry' && searchParams.task === String(task.id) ? true : undefined}>
                  <summary className="cursor-pointer text-sm font-medium text-violet-800">{t('Lesson and knowledge check')}</summary>
                  <p className="my-2 text-sm">{t(lesson.text)}</p>
                  <form action={submitOnboardingQuiz} className="space-y-2 text-sm">
                    <input type="hidden" name="task" value={task.id}/>
                    <fieldset><legend className="font-semibold">{t(lesson.question)}</legend>
                      {lesson.options.map((option, index) => <label key={option} className="mt-2 flex items-center gap-2">
                        <input type="radio" name="answer" value={index} required/>{t(option)}
                      </label>)}
                    </fieldset>
                    <button className="hr-button">{t('Check answer')}</button>
                  </form>
                </details>}
              {task.status === 'open' && (!task.lesson_key || task.quiz_passed_at) &&
                <form action={updateShiftTask} className="mt-2"><input type="hidden" name="task" value={task.id}/>
                  <button className="hr-button" name="intent" value="ready">{t('Ready for sign-off')}</button></form>}
            </li>;
          })}
          {active.map((record,index) => <li id={index === 0 ? "records" : undefined} key={`hr-${record.id}`} className="scroll-mt-32 py-3"><Link className="hr-link" href={`/hr?person=${person?.id}#record-${record.id}`}>{record.title}</Link>
            {record.due_date && <span className="ml-3 text-sm text-slate-600">{t('Due {date}', {date:formatHrDate(locale, record.due_date)})}</span>}</li>)}
        </ul>
      </section>}
      <section className="hr-panel">
        <h2 className="text-xl font-semibold">{t('Store notices')}</h2>
        {!notices.length && <p className="mt-2 text-sm text-slate-600">{t('No notices in this view.')}</p>}
        <ul className="mt-3 divide-y divide-slate-100">
          {notices.map(n => <li key={n.id} className="py-4">
            <h3 className="font-semibold">{n.title}</h3>
            <p className="text-xs text-slate-600">{n.store ?? t('All stores')} · {t(n.audience === 'leads' ? 'Store Leads' : n.audience === 'team' ? 'Team members' : 'Everyone')}</p>
            <p className="my-2 whitespace-pre-wrap break-words text-sm">{n.body}</p>
            <div className="flex flex-wrap items-center gap-4">
              {n.requires_ack && (n.acknowledged ? <p className="text-sm text-green-800">{t('Acknowledged')}</p> :
                ctx.eligible && (!n.store_id || ctx.locations.includes(n.store_id)) && (n.audience === 'all' || n.audience === (ctx.leader ? 'leads' : 'team')) ?
                <form action={acknowledgeNotice}><input type="hidden" name="notice" value={n.id}/><button className="hr-button">{t('Acknowledge')}</button></form> : null)}
              {ctx.editor && <><Link className="hr-link text-sm" href={`/staff/my-week/receipts?notice=${n.id}`}>Read receipts</Link>
                <form action={archiveNotice}><input type="hidden" name="notice" value={n.id}/><button className="hr-link text-sm">Archive</button></form></>}
            </div>
          </li>)}
        </ul>
        {ctx.editor && <details className="mt-4"><summary className="cursor-pointer font-semibold text-violet-800">Publish a notice</summary>
          <form action={publishNotice} className="hr-form">
            <label>Title<input name="title" maxLength={120} required /></label>
            <label>Location<select name="store"><option value="">All stores</option>{stores.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label>Audience<select name="audience"><option value="all">Everyone</option><option value="leads">Store Leads</option><option value="team">Team members</option></select></label>
            <label className="hr-check"><input name="ack" type="checkbox"/> Require acknowledgement</label>
            <label className="sm:col-span-2">Notice<textarea name="body" rows={4} maxLength={5000} required /></label>
            <div><button className="hr-button">Publish notice</button></div>
          </form>
        </details>}
      </section>
    </StaffInputShell>
  );
}


