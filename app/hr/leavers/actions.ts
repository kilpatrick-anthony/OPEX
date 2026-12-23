'use server';

import type { NeonQueryPromise } from '@neondatabase/serverless';
import { redirect } from 'next/navigation';
import { getHrActor, getHrPerson, manages } from '@/lib/hrAccess';
import { dublinDate } from '@/lib/hrTypes';
import { leaverSteps } from '@/lib/hrWorkflows';
import { workflowsDatabase } from '@/lib/hrWorkflowsDb';
import { formId, isDate, textField } from '@/lib/peopleDevelopmentDb';

export async function changeLeaverPlan(form: FormData) {
  const actor = await getHrActor();
  const id = formId(textField(form, 'person'));
  const path = id ? `/hr/leavers?person=${id}&result=` : '/hr/leavers?result=';
  if (!actor || !id) redirect(path + 'error');
  const person = await getHrPerson(actor, id);
  if (!person || person.archived_at || person.user_id === actor.id || !manages(actor, person)) redirect(path + 'error');

  const sql = await workflowsDatabase();
  const intent = textField(form, 'intent');
  const lastDay = textField(form, 'last_day');
  const step = textField(form, 'step');
  let changed: Record<string, unknown>[];
  async function mutate(query: NeonQueryPromise<false, false>) {
    const [, result] = await sql.transaction([sql`SELECT pg_advisory_xact_lock(56431906, ${id}::integer)`, query]);
    return result;
  }

  if (intent === 'save' && isDate(lastDay)) {
    changed = await mutate(sql`
      WITH locked AS (
        SELECT id FROM hr_people WHERE id=${id} AND archived_at IS NULL
          AND store_id IS NOT DISTINCT FROM ${person.store_id} FOR UPDATE
      ), saved AS (
        INSERT INTO hr_leaver_plans (person_id,last_day) SELECT id,${lastDay} FROM locked
        ON CONFLICT (person_id) DO UPDATE SET last_day=excluded.last_day, cancelled_at=NULL
        WHERE hr_leaver_plans.completed_at IS NULL RETURNING person_id
      )
      INSERT INTO hr_events (person_id,actor,event) SELECT person_id,${actor.id},'Leaver plan saved' FROM saved RETURNING person_id
    `);
  } else if (intent === 'complete' || intent === 'reopen') {
    if (!Object.hasOwn(leaverSteps, step) || (['access','records'].includes(step) && !actor.isDirector)) redirect(path + 'error');
    const complete = intent === 'complete';
    const event = `Leaver checklist · ${leaverSteps[step as keyof typeof leaverSteps]} · ${complete ? 'done' : 'reopened'}`;
    changed = await mutate(sql`
      WITH eligible AS (
        SELECT lp.person_id FROM hr_leaver_plans lp JOIN hr_people p ON p.id=lp.person_id
        WHERE p.id=${id} AND p.archived_at IS NULL AND p.store_id IS NOT DISTINCT FROM ${person.store_id}
          AND lp.completed_at IS NULL AND lp.cancelled_at IS NULL FOR UPDATE OF p, lp
      ), completed AS (
        INSERT INTO hr_leaver_steps (person_id,step,completed_by)
        SELECT person_id,${step},${actor.id} FROM eligible WHERE ${complete}
        ON CONFLICT DO NOTHING RETURNING person_id
      ), reopened AS (
        DELETE FROM hr_leaver_steps st USING eligible e
        WHERE NOT ${complete} AND st.person_id=e.person_id AND st.step=${step} RETURNING st.person_id
      )
      INSERT INTO hr_events (person_id,actor,event)
      SELECT person_id,${actor.id},${event} FROM (SELECT * FROM completed UNION ALL SELECT * FROM reopened) changes
      RETURNING person_id
    `);
  } else if (intent === 'cancel') {
    changed = await mutate(sql`
      WITH eligible AS (
        SELECT p.id FROM hr_people p WHERE p.id=${id} AND p.archived_at IS NULL
          AND p.store_id IS NOT DISTINCT FROM ${person.store_id} FOR UPDATE
      ), cancelled AS (
        UPDATE hr_leaver_plans lp SET cancelled_at=now() FROM eligible e
        WHERE lp.person_id=e.id AND lp.completed_at IS NULL AND lp.cancelled_at IS NULL RETURNING lp.person_id
      ), reset AS (
        DELETE FROM hr_leaver_steps st USING cancelled c WHERE st.person_id=c.person_id
      )
      INSERT INTO hr_events (person_id,actor,event) SELECT person_id,${actor.id},'Leaver plan cancelled' FROM cancelled RETURNING person_id
    `);
  } else if (intent === 'archive' && actor.isAdmin && form.get('confirmed') === 'yes') {
    // Deactivate an ordinary personal login only. Privileged and shared logins require separate account review.
    changed = await mutate(sql`
      WITH candidate AS (
        SELECT p.id,p.user_id FROM hr_people p JOIN hr_leaver_plans lp ON lp.person_id=p.id
        WHERE p.id=${id} AND p.archived_at IS NULL AND p.user_id IS DISTINCT FROM ${actor.id}
          AND lp.completed_at IS NULL AND lp.cancelled_at IS NULL AND lp.last_day<=${dublinDate()}::date
          AND (SELECT count(*) FROM hr_leaver_steps WHERE person_id=p.id)=${Object.keys(leaverSteps).length}
        FOR UPDATE OF p,lp
      ), login AS MATERIALIZED (
        SELECT u.id,u.role,u.isactive FROM users u JOIN candidate c ON c.user_id=u.id FOR UPDATE OF u
      ), approved AS (
        SELECT c.* FROM candidate c
        WHERE c.user_id IS NULL OR EXISTS (SELECT 1 FROM login u WHERE NOT u.isactive OR u.role IN ('employee','field_team'))
      ), disabled AS (
        UPDATE users u SET isactive=false FROM approved a WHERE u.id=a.user_id AND u.isactive
          AND u.role IN ('employee','field_team') RETURNING u.id
      ), archived AS (
        UPDATE hr_people p SET archived_at=now() FROM approved a WHERE p.id=a.id RETURNING p.id
      ), finished AS (
        UPDATE hr_leaver_plans lp SET completed_at=now() FROM archived p
        WHERE lp.person_id=p.id RETURNING lp.person_id
      )
      INSERT INTO hr_events (person_id,actor,event)
      SELECT person_id,${actor.id},'Leaver plan completed and profile archived' FROM finished RETURNING person_id
    `);
  } else {
    redirect(path + 'error');
  }

  redirect(path + (changed.length ? 'saved' : 'error'));
}
