'use server';

import { redirect } from 'next/navigation';
import { getHrPerson, manages } from '@/lib/hrAccess';
import { listCoachingFindings } from '@/lib/peopleOaker';
import { developmentDatabase, formId, getDevelopmentActor, textField } from '@/lib/peopleDevelopmentDb';
import { firstShifts, skillLabels, standardSkills } from '@/lib/peopleDevelopment';

function result(path = '/hr/skills', ok = false): never {
  redirect(`${path}?result=${ok ? 'saved' : 'error'}`);
}

export async function assignFirstShifts(form: FormData) {
  const ctx = await getDevelopmentActor();
  const id = formId(textField(form, 'person'));
  if (!ctx?.hr || !id) return result();
  const person = await getHrPerson(ctx.hr, id);
  if (!person || person.archived_at || !manages(ctx.hr, person) || !person.store_id) return result();
  const tasks = person.title.toLowerCase().includes('lead')
    ? [...firstShifts.slice(0, 4), { shift: 5, skill: 'handover', title: 'Run a handover and review the escalation procedure' }]
    : firstShifts;
  const sql = await developmentDatabase();
  await sql`INSERT INTO hr_shift_tasks (person_id, store_id, shift, title, skill, status, completed_at, completed_by)
    SELECT ${id}, ${person.store_id}, task.shift, task.title, task.skill,
      CASE WHEN signoff.signed_by IS NOT NULL THEN 'complete' ELSE 'open' END,
      CASE WHEN signoff.signed_by IS NOT NULL THEN now() END, signoff.signed_by
    FROM jsonb_to_recordset(${JSON.stringify(tasks)}::jsonb) AS task(shift integer, title text, skill text)
    LEFT JOIN hr_skill_checks signoff ON signoff.person_id = ${id} AND signoff.skill = task.skill
      AND signoff.location = CASE WHEN task.skill IN ('induction','close','handover') THEN ${person.store_id} ELSE 0 END
      AND signoff.status IN ('signed_off','trainer')
    ON CONFLICT DO NOTHING`;
  return result('/hr/skills', true);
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
  const skill = standardSkills.find(s => s.key === task.skill);
  const location = skill?.local ? task.store_id : 0;
  const updated = await sql`
    WITH changed AS (
      UPDATE hr_shift_tasks SET status = ${ready ? 'ready' : 'complete'}, evidence = ${evidence},
        completed_at = CASE WHEN NOT ${ready} THEN now() END, completed_by = CASE WHEN NOT ${ready} THEN ${ctx.user.id}::integer END
      WHERE id = ${id} AND (${ready} AND status = 'open' OR NOT ${ready} AND status IN ('open','ready'))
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

export async function setSkillStatus(form: FormData) {
  const ctx = await getDevelopmentActor();
  const id = formId(textField(form, 'person'));
  const skill = standardSkills.find(s => s.key === textField(form, 'skill'));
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
  if (!ctx?.hr || !id || !findingId || !title || title.length > 160 ||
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
