'use server';

import { cultureSurveyLimits } from '@/lib/cultureQuestionBank';
import { randomUUID } from 'node:crypto';
import { redirect } from 'next/navigation';
import { developmentDatabase, formId, getDevelopmentActor, isDate, textField } from '@/lib/peopleDevelopmentDb';
import { dublinDate } from '@/lib/hrTypes';
import { followUpStatuses, minimumCultureResponses } from '@/lib/peopleDevelopment';

const list = '/staff/culture/manage';
const failed = (path: string) => redirect(`${path}?result=error`);
const report = (id: number) => `${list}/${id}`;

export async function saveSurvey(form: FormData) {
  const ctx = await getDevelopmentActor();
  if (!ctx?.editor) return failed('/staff/culture');
  const id = formId(textField(form, 'survey'));
  const path = id ? report(id) : list;
  const title = textField(form, 'title'), intro = textField(form, 'intro');
  const opens = textField(form, 'opens'), closes = textField(form, 'closes');
  const questions = textField(form, 'questions').split('\n').map(l=>l.trim()).filter(Boolean).map(line => {
    const split = line.indexOf('|');
    return [line.slice(0, Math.max(0, split)).trim(), split >= 0 ? line.slice(split+1).trim() : ''];
  });
  const prompts = textField(form, 'prompts').split('\n').map(l=>l.trim()).filter(Boolean);
  if (!title || title.length > 120 || intro.length > 2000 || !isDate(opens) || !isDate(closes) || closes < opens ||
    !questions.length || questions.length > cultureSurveyLimits.rating || questions.some(([theme,q])=>!theme || theme.length > 80 || !q || q.length > 240) ||
    prompts.length > cultureSurveyLimits.comment || prompts.some(p=>p.length>240)) return failed(path);
  const sql = await developmentDatabase();
  const rows = id ? await sql`UPDATE hr_culture_surveys SET title=${title}, intro=${intro}, opens=${opens}, closes=${closes},
    questions=${JSON.stringify(questions)}::jsonb, prompts=${JSON.stringify(prompts)}::jsonb WHERE id=${id} AND NOT published RETURNING id`
    : await sql`INSERT INTO hr_culture_surveys (title,intro,opens,closes,questions,prompts)
      VALUES (${title},${intro},${opens},${closes},${JSON.stringify(questions)}::jsonb,${JSON.stringify(prompts)}::jsonb) RETURNING id`;
  if (!rows.length) return failed(path);
  redirect(`${report(rows[0].id)}?result=saved`);
}

export async function changeSurveyState(form: FormData) {
  const ctx = await getDevelopmentActor();
  const id = formId(textField(form, 'survey'));
  if (!ctx?.editor || !id) return failed(list);
  const sql = await developmentDatabase();
  const intent = form.get('intent');
  const rows = intent === 'publish' ? await sql`UPDATE hr_culture_surveys SET published=true
    WHERE id=${id} AND NOT published AND closes >= ${dublinDate()}::date RETURNING id` :
    intent === 'close' ? await sql`UPDATE hr_culture_surveys SET closed=true
      WHERE id=${id} AND published AND NOT closed AND ${dublinDate()}::date BETWEEN opens AND closes RETURNING id` : [];
  redirect(`${report(id)}?result=${rows.length ? 'saved' : 'error'}`);
}

export async function submitCultureSurvey(form: FormData) {
  const ctx = await getDevelopmentActor();
  const id = formId(textField(form, 'survey'));
  if (!ctx?.eligible || !id) return failed('/staff/culture');
  const path = `/staff/culture/${id}`;
  const sql = await developmentDatabase();
  const today = dublinDate();
  const [survey] = await sql`SELECT questions, prompts FROM hr_culture_surveys
    WHERE id=${id} AND published AND NOT closed AND ${today}::date BETWEEN opens AND closes`;
  if (!survey) return failed(path);
  const questions = survey.questions as [string,string][];
  const prompts = survey.prompts as string[];
  const ratings = questions.map((_,i)=>textField(form,`rating-${i}`));
  const comments = prompts.map((_,i)=>textField(form,`comment-${i}`));
  const priority = textField(form,'priority');
  if (ratings.some(r=>!/^[0-5]$/.test(r)) || ratings.every(r=>r==='0') ||
    comments.some(c=>c.length>1500) || (priority && !questions.some(q=>q[0]===priority))) return failed(path);

  // The participation row prevents a repeat submission. Its columns never identify a response.
  const [row] = await sql`
    WITH open_survey AS (
      SELECT id FROM hr_culture_surveys WHERE id=${id} AND published AND NOT closed AND ${today}::date BETWEEN opens AND closes FOR SHARE
    ), participation AS (
      INSERT INTO hr_culture_participation (survey_id, account_id) SELECT id, ${ctx.user.id} FROM open_survey
      ON CONFLICT DO NOTHING RETURNING survey_id
    ), collected AS (
      INSERT INTO hr_culture_responses (id,survey_id,ratings,comments)
      SELECT ${randomUUID()}::uuid,survey_id,${JSON.stringify({values:ratings.map(Number),priority})}::jsonb,${JSON.stringify(comments)}::jsonb
      FROM participation RETURNING survey_id
    )
    SELECT EXISTS (SELECT 1 FROM collected) AS saved, EXISTS (SELECT 1 FROM open_survey) AS open
  `;
  if (!row.open) return failed(path);
  redirect(`${path}?result=${row.saved ? 'saved' : 'done'}`);
}

export async function saveSurveyFollowUp(form: FormData) {
  const ctx = await getDevelopmentActor();
  const id = formId(textField(form, 'survey'));
  if (!ctx?.editor || !id) return failed(list);
  const sql = await developmentDatabase();
  const [ready] = await sql`SELECT s.id FROM hr_culture_surveys s WHERE s.id=${id} AND s.published
    AND (s.closed OR s.closes < ${dublinDate()}::date)
    AND (SELECT count(*) FROM hr_culture_responses WHERE survey_id=s.id) >= ${minimumCultureResponses}`;
  if (!ready) return failed(report(id));
  const intent = form.get('intent');
  if (intent === 'summary') {
    const summary = textField(form,'summary');
    if (summary.length > 5000) return failed(report(id));
    await sql`UPDATE hr_culture_surveys SET summary=${summary} WHERE id=${id}`;
  } else {
    const action = formId(textField(form, 'action'));
    const title = textField(form,'title'), due = textField(form,'due'), owner = formId(textField(form,'owner'));
    const note = textField(form,'update'), status = textField(form,'status') || 'open';
    if (!title || title.length > 160 || !isDate(due) || !owner || !Object.hasOwn(followUpStatuses,status) || note.length > 2500) return failed(report(id));
    const rows = action ? await sql`UPDATE hr_culture_actions SET title=${title}, due=${due}, owner=${owner},
      status=${status}, update_note=${note} WHERE id=${action} AND survey_id=${id} AND EXISTS (
        SELECT 1 FROM users WHERE id=${owner} AND role IN ('director','super_admin') AND isactive) RETURNING id`
      : await sql`INSERT INTO hr_culture_actions (survey_id,title,due,owner,status,update_note)
        SELECT ${id},${title},${due},id,${status},${note} FROM users WHERE id=${owner} AND role IN ('director','super_admin')
          AND isactive RETURNING id`;
    if (!rows.length) return failed(report(id));
  }
  redirect(`${report(id)}?result=saved`);
}
