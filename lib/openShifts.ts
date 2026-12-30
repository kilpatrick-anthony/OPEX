import 'server-only';
import { scope } from '@/lib/companyServer';
import type { HrActor } from '@/lib/hrAccess';
import { rosterDatabase } from '@/lib/hrRosterDb';
import { formId, isDate } from '@/lib/peopleDevelopmentDb';
import { clockMinutes } from '@/lib/hrAttendance';
import { minutesField } from '@/lib/shiftReview';
import { notifyShifts } from '@/lib/rosterPush';

export async function offersForWeek(actor: HrActor, store: number | null, week: string) {
  if (store ? !actor.isDirector && !actor.stores.includes(store) : !actor.personId) return [];
  const sql = await rosterDatabase();
  return sql`SELECT o.id,s.name,to_char(o.starts AT TIME ZONE 'Europe/Dublin','Dy DD Mon · HH24:MI') AS start_label,
  to_char(o.ends AT TIME ZONE 'Europe/Dublin','HH24:MI') AS finish_label,o.planned_unpaid,
  (o.ends AT TIME ZONE 'Europe/Dublin')::date>(o.starts AT TIME ZONE 'Europe/Dublin')::date AS overnight,
  coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',p.name,'self',p.user_id=${actor.id},
   'declined',c.declined_by IS NOT NULL) ORDER BY c.requested_at) FILTER(WHERE c.id IS NOT NULL),'[]') AS claims
 FROM hr_open_shifts o JOIN stores s ON s.id=o.store_id AND s.isactive
 LEFT JOIN hr_shift_claims c ON c.offer=o.id AND c.withdrawn_at IS NULL
  AND (${!!store} OR c.person_id=${actor.personId})
 LEFT JOIN hr_people p ON p.id=c.person_id
 WHERE o.scope=${scope} AND o.starts>now() AND o.closed_at IS NULL
  AND (o.starts AT TIME ZONE 'Europe/Dublin')::date BETWEEN ${week}::date AND ${week}::date+6
  AND CASE WHEN ${!!store} THEN s.id=${store} ELSE EXISTS(
    SELECT 1 FROM hr_people me WHERE me.id=${actor.personId} AND me.user_id=${actor.id}
    AND me.archived_at IS NULL AND (s.id=me.store_id OR s.id=ANY(me.secondary_store_ids))
    AND (me.start_date IS NULL OR me.start_date<=(o.starts AT TIME ZONE 'Europe/Dublin')::date)) END
 GROUP BY o.id,s.name ORDER BY o.starts,o.id`;
}

export async function openShiftAction(actor: HrActor, data: FormData, action: string) {
  const field = (key: string) => String(data.get(key) ?? '');
  const store = formId(field('store')),
    offer = formId(field('offer')),
    claim = formId(field('claim'));
  const manage = action !== 'claim' && action !== 'unclaim';
  if (manage ? !store || (!actor.isDirector && !actor.stores.includes(store)) : store || !actor.personId)
    return false;
  const sql = await rosterDatabase();
  if (action === 'offer') {
    const day = field('day'),
      from = field('from'),
      to = field('to'),
      planned = minutesField(field('planned')),
      key = field('requestKey');
    if (
      !isDate(day) ||
      clockMinutes(from) === null ||
      clockMinutes(to) === null ||
      from === to ||
      planned === null ||
      !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(key)
    )
      return false;
    const posted = await sql`WITH times AS (SELECT ${day}::date+${from}::time AS a,
    ${day}::date+${to}::time+CASE WHEN ${to < from} THEN interval '1 day' ELSE interval '0' END AS b),
    bounds AS (SELECT *,a AT TIME ZONE 'Europe/Dublin' AS lo,b AT TIME ZONE 'Europe/Dublin' AS hi FROM times)
    INSERT INTO hr_open_shifts(scope,store_id,starts,ends,planned_unpaid,created_by,request_key)
    SELECT ${scope},s.id,lo,hi,${planned},${actor.id},${key}::uuid FROM bounds JOIN stores s ON s.id=${store}
    WHERE s.isactive AND lo>now() AND hi-lo>make_interval(mins=>${planned})
      AND lo AT TIME ZONE 'Europe/Dublin'=a AND hi AT TIME ZONE 'Europe/Dublin'=b
    ON CONFLICT DO NOTHING RETURNING id`;
    return posted.length === 1;
  }
  if (!offer) return false;
  // The same lock protects roster edits, holiday decisions, swaps and availability changes.
  const lock = sql`SELECT pg_advisory_xact_lock(56431946,0)`;
  if (action === 'closeOffer') {
    const [, closed] = await sql.transaction([
      lock,
      sql`UPDATE hr_open_shifts SET closed_at=now(),closed_by=${actor.id}
    WHERE id=${offer} AND scope=${scope} AND store_id=${store} AND closed_at IS NULL AND starts>now() RETURNING id`,
    ]);
    return closed.length === 1;
  }
  if (action === 'pass' || action === 'unclaim') {
    const [, changed] = await sql.transaction([
      lock,
      sql`UPDATE hr_shift_claims c
    SET withdrawn_at=CASE WHEN ${!manage} THEN now() END,declined_by=CASE WHEN ${manage} THEN ${actor.id}::int END
    FROM hr_open_shifts o WHERE c.id=${claim} AND o.id=${offer} AND c.offer=o.id AND o.scope=${scope}
    AND c.withdrawn_at IS NULL AND c.declined_by IS NULL AND o.closed_at IS NULL AND o.starts>now()
    AND CASE WHEN ${manage} THEN o.store_id=${store} AND c.person_id IS DISTINCT FROM ${actor.personId}::int
      ELSE c.person_id=${actor.personId} END RETURNING c.id`,
    ]);
    return changed.length === 1;
  }
  if (action !== 'claim' && action !== 'assign') return false;
  // Recheck the employee at both request and publication, including overnight conflicts.
  const [, rows] = await sql.transaction([
    lock,
    sql`WITH eligible AS (
   SELECT o.*,p.id AS person FROM hr_open_shifts o JOIN stores s ON s.id=o.store_id AND s.isactive
   LEFT JOIN hr_shift_claims c ON c.offer=o.id AND c.id=${claim} AND c.withdrawn_at IS NULL AND c.declined_by IS NULL
   JOIN hr_people p ON p.id=CASE WHEN ${manage} THEN c.person_id ELSE ${actor.personId}::int END
   WHERE o.id=${offer} AND o.scope=${scope} AND o.closed_at IS NULL AND o.starts>statement_timestamp()
    AND CASE WHEN ${manage} THEN o.store_id=${store} AND p.user_id<>${actor.id} ELSE p.user_id=${actor.id} END
    AND p.archived_at IS NULL AND (s.id=p.store_id OR s.id=ANY(p.secondary_store_ids))
    AND (p.start_date IS NULL OR p.start_date<=(o.starts AT TIME ZONE 'Europe/Dublin')::date)
    AND NOT EXISTS(SELECT 1 FROM hr_roster_shifts r WHERE r.scope=o.scope AND r.person_id=p.id
      AND r.cancelled_at IS NULL AND r.starts<o.ends AND r.ends>o.starts)
    AND NOT EXISTS(SELECT 1 FROM hr_unavailable u WHERE u.scope=o.scope AND u.person_id=p.id
      AND u.day<(o.ends AT TIME ZONE 'Europe/Dublin') AND u.day>=(o.starts AT TIME ZONE 'Europe/Dublin')::date)
    AND NOT EXISTS(SELECT 1 FROM hr_roster_leave l WHERE l.scope=o.scope AND l.person_id=p.id AND l.status='approved'
      AND l.first_day<(o.ends AT TIME ZONE 'Europe/Dublin') AND l.last_day>=(o.starts AT TIME ZONE 'Europe/Dublin')::date)
 ), requested AS (
   INSERT INTO hr_shift_claims(offer,person_id) SELECT id,person FROM eligible WHERE ${!manage}
   ON CONFLICT DO NOTHING RETURNING id
 ), published AS (
   INSERT INTO hr_roster_shifts(scope,store_id,person_id,starts,ends,planned_unpaid,created_by,published_at,published_by)
   SELECT scope,store_id,person,starts,ends,planned_unpaid,created_by,now(),${actor.id} FROM eligible WHERE ${manage} RETURNING id
 ), filled AS (
   UPDATE hr_open_shifts o SET closed_at=now(),closed_by=${actor.id},assigned_shift=r.id FROM published r
   WHERE o.id=${offer} RETURNING r.id
 ) SELECT id FROM requested UNION ALL SELECT id FROM filled`,
  ]);
  if (manage && rows.length)
    await notifyShifts([rows[0].id], 'published').catch(() => console.warn('Roster alerts unavailable'));
  return rows.length === 1;
}
