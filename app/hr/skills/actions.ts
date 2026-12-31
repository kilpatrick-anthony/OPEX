'use server';
import { readStarterPolicy } from '@/lib/starterPolicyServer';
import { packFor } from '@/lib/starterPolicy';


import { redirect } from 'next/navigation';
import { getHrPerson, manages } from '@/lib/hrAccess';
import { getModules } from '@/lib/companyServer';
import { listCoachingFindings } from '@/lib/peopleOaker';
import { developmentDatabase, formId, getDevelopmentActor, textField } from '@/lib/peopleDevelopmentDb';
import { skillLabels } from '@/lib/peopleDevelopment';
import { readShiftPlan,lessonArchive } from '@/lib/shiftPlanServer';
import { tasksFor } from '@/lib/shiftPlan';

function result(path = '/hr/skills', ok = false): never {
  redirect(`${path}${path.includes('?') ? '&' : '?'}result=${ok ? 'saved' : 'error'}`);
}

export async function assignFirstShifts(form: FormData) {
  const ctx = await getDevelopmentActor();
  const id = formId(textField(form, 'person'));
  if (!ctx?.hr || !id) return result();
  const person = await getHrPerson(ctx.hr, id);
  if (!person || person.archived_at || !manages(ctx.hr, person)) return result();
  const destination = `/hr/skills?person=${id}`;
  const store = formId(textField(form, 'location')) ?? person.store_id;
  if (!store || ![person.store_id, ...person.secondary_store_ids].includes(store) ||
      (!ctx.hr.isDirector && !ctx.hr.stores.includes(store))) return result(destination);

  const pack = textField(form, 'pack') || packFor((await readStarterPolicy()).policy,person.title);
  if (pack !== 'team' && pack !== 'lead') return result(destination);
  const plan=await readShiftPlan();
  if(textField(form,'revision')!==String(plan.revision)) return result(destination);
  const tasks = tasksFor(plan.lessons,pack);
  const sql = await developmentDatabase();
  const assigned = await sql`INSERT INTO hr_shift_tasks (person_id, store_id, shift, title, skill, lesson_key, status, completed_at, completed_by)
    SELECT p.id, s.id, task.shift, task.title, task.skill, task.skill,
      CASE WHEN signoff.signed_by IS NOT NULL THEN 'complete' ELSE 'open' END,
      CASE WHEN signoff.signed_by IS NOT NULL THEN now() END, signoff.signed_by
    FROM hr_people p JOIN stores s ON s.id=${store} AND s.isactive
      AND (s.id=p.store_id OR s.id=ANY(p.secondary_store_ids))
    CROSS JOIN jsonb_to_recordset(${JSON.stringify(tasks.map(t=>({...t,is_local:t.local})))}::jsonb) AS task(shift integer, title text, skill text, is_local boolean)
    LEFT JOIN hr_skill_checks signoff ON signoff.person_id = p.id AND signoff.skill = task.skill
      AND signoff.location = CASE WHEN task.is_local THEN s.id ELSE 0 END
      AND signoff.status IN ('signed_off','trainer')
    WHERE p.id=${id} AND p.archived_at IS NULL
      AND (${ctx.hr.isDirector} OR (p.user_id IS DISTINCT FROM ${ctx.user.id} AND p.store_id=ANY(${ctx.hr.stores}::integer[])))
    ON CONFLICT DO NOTHING RETURNING id`;
  return result(destination, assigned.length > 0);
}

export async function updateShiftTask(form: FormData) {
  const ctx = await getDevelopmentActor();
  const id = formId(textField(form, 'task'));
  const ready = form.get('intent') === 'ready';
  const path = ready ? '/staff/my-week' : '/hr/skills';
  if (!ctx?.hr || !id) return result(path);
  const sql = await developmentDatabase();
  const [task] = await sql`SELECT id, person_id, store_id, skill FROM hr_shift_tasks WHERE id = ${id}`;
  if (!task) return result(path);
  const person = await getHrPerson(ctx.hr, task.person_id);
  if (!person || person.archived_at || (ready ? person.user_id !== ctx.user.id : !manages(ctx.hr, person))) return result(path);
  const evidence = textField(form, 'evidence');
  if (evidence.length > 2000) return result(path);
  const skill = task.skill ? (await lessonArchive([task.skill])).get(task.skill) : undefined;
  if(task.skill && !skill) return result(path);
  const location = skill?.local ? task.store_id : 0;
  const updated = await sql`
    WITH changed AS (
      UPDATE hr_shift_tasks SET status = ${ready ? 'ready' : 'complete'}, evidence = ${evidence},
        completed_at = CASE WHEN NOT ${ready} THEN now() END, completed_by = CASE WHEN NOT ${ready} THEN ${ctx.user.id}::integer END
      WHERE id = ${id} AND (lesson_key IS NULL OR quiz_passed_at IS NOT NULL)
        AND (${ready} AND status = 'open' OR NOT ${ready} AND status IN ('open','ready'))
      RETURNING person_id, skill
    ), signed AS (
      INSERT INTO hr_skill_checks (person_id, skill, location, status, evidence, signed_by)
      SELECT person_id, skill, ${location}, 'signed_off', ${evidence}, ${ctx.user.id} FROM changed
      WHERE NOT ${ready} AND skill IS NOT NULL AND ${location}::integer IS NOT NULL
      ON CONFLICT (person_id, skill, location) DO UPDATE SET status = excluded.status,
        evidence = excluded.evidence, signed_by = excluded.signed_by, signed_at = now()
      WHERE hr_skill_checks.status = 'learning'
    )
    SELECT person_id FROM changed
  `;
  return result(path, updated.length > 0);
}

export async function submitOnboardingQuiz(form: FormData) {
  const ctx = await getDevelopmentActor();
  const id = formId(textField(form, 'task'));
  if (!ctx?.eligible || !ctx.hr?.personId || !id) return result('/staff/my-week');
  const sql = await developmentDatabase();
  const [task] = await sql`SELECT t.lesson_key FROM hr_shift_tasks t JOIN hr_people p ON p.id=t.person_id
    WHERE t.id=${id} AND p.id=${ctx.hr.personId} AND p.user_id=${ctx.user.id} AND p.archived_at IS NULL
      AND t.status='open' AND t.quiz_passed_at IS NULL`;
  const lesson = task?.lesson_key ? (await lessonArchive([task.lesson_key])).get(task.lesson_key) : undefined;
  if (!lesson || textField(form, 'answer') !== String(lesson.answer)) {
    redirect(`/staff/my-week?result=quiz-retry&task=${id}#task-${id}`);
  }
  const changed = await sql`UPDATE hr_shift_tasks t SET quiz_passed_at=now() FROM hr_people p
    WHERE t.id=${id} AND t.person_id=p.id AND p.user_id=${ctx.user.id} AND p.archived_at IS NULL
      AND t.status='open' AND t.quiz_passed_at IS NULL AND t.lesson_key=${task.lesson_key} RETURNING t.id`;
  redirect(`/staff/my-week?result=${changed.length ? 'quiz-passed' : 'error'}#task-${id}`);
}

export async function setSkillStatus(form: FormData) {
  const ctx = await getDevelopmentActor();
  const id = formId(textField(form, 'person'));
  if(!ctx?.hr||!id) return result();
  const skill = (await readShiftPlan()).lessons.find(s => s.key === textField(form, 'skill'));
  const status = textField(form, 'status');
  const evidence = textField(form, 'evidence');
  if (!ctx?.hr || !id || !skill || !Object.hasOwn(skillLabels, status) || evidence.length > 2000) return result();
  const person = await getHrPerson(ctx.hr, id);
  if (!person || person.archived_at || !manages(ctx.hr, person)) return result();
  const location = skill.local ? formId(textField(form, 'location')) ?? person.store_id : 0;
  if (skill.local && (!location || ![person.store_id, ...person.secondary_store_ids].includes(location))) return result();
  const sql = await developmentDatabase();
  await sql`
    INSERT INTO hr_skill_checks (person_id, skill, location, status, evidence, signed_by)
    VALUES (${id}, ${skill.key}, ${location}, ${status}, ${evidence}, ${ctx.user.id})
    ON CONFLICT (person_id, skill, location) DO UPDATE SET status = excluded.status,
      evidence = excluded.evidence, signed_by = excluded.signed_by, signed_at = now()
  `;
  return result('/hr/skills', true);
}

export async function assignOakerCoaching(form: FormData) {
  const ctx = await getDevelopmentActor();
  const id = formId(textField(form, 'person'));
  const findingId = formId(textField(form, 'finding'));
  const title = textField(form, 'title');
  if (!(await getModules()).enabled.includes('oaker') || !ctx?.hr || !id || !findingId || !title || title.length > 160 ||
      (ctx.user.role !== 'super_admin' && !ctx.user.portalAccess.includes('oaker'))) return result();
  const person = await getHrPerson(ctx.hr, id);
  if (!person || person.archived_at || !manages(ctx.hr, person)) return result();
  const stores = [person.store_id, ...person.secondary_store_ids].filter(s => s !== null);
  const [finding] = await listCoachingFindings(ctx, stores, findingId);
  if (!finding) return result();
  const sql = await developmentDatabase();
  await sql`INSERT INTO hr_shift_tasks (person_id, store_id, title, finding_id, finding_title)
    VALUES (${id}, ${finding.store}, ${title}, ${finding.id}, ${finding.title}) ON CONFLICT DO NOTHING`;
  return result('/hr/skills', true);
}


