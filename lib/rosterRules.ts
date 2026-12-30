import 'server-only';
import { scope } from '@/lib/companyServer';
import { rosterDatabase } from '@/lib/hrRosterDb';
import type { HrActor } from '@/lib/hrAccess';
import { workforceInputsDatabase } from '@/lib/hrWorkforceInputsDb';
import { isDate, formId } from '@/lib/peopleDevelopmentDb';
import { dublinDate } from '@/lib/hrTypes';
import { clockMinutes } from '@/lib/hrAttendance';

export async function policy() {
  const sql = await rosterDatabase();
  const [item] = await sql`SELECT early,alerts,revision FROM hr_roster_policy WHERE scope=${scope}`;
  return item ?? { early: 60, alerts: true, revision: 0 };
}

export async function savingRules(actor: HrActor, data: FormData) {
  const get = (key: string) => String(data.get(key) ?? '').trim();
  const action = get('action'),
    store = formId(get('store'));
  const sql = await rosterDatabase();
  if (action === 'policy' && actor.isAdmin) {
    const early = get('early'),
      revision = Number(get('revision'));
    if (!/^\d{1,3}$/.test(early) || Number(early) > 240 || !Number.isInteger(revision)) return false;
    const rows = await sql`INSERT INTO hr_roster_policy(scope,early,alerts)
     VALUES(${scope},${Number(early)},${data.has('alerts')})
     ON CONFLICT(scope) DO UPDATE SET early=excluded.early,alerts=excluded.alerts,revision=hr_roster_policy.revision+1
     WHERE hr_roster_policy.revision=${revision} RETURNING scope`;
    return rows.length === 1;
  }
  const day = get('day');
  if (action === 'accrual' && actor.isAdmin && isDate(day)) {
    const percent = get('percent');
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(percent) || Number(percent) > 100) return false;
    const rows = await sql`INSERT INTO hr_accrual_rates VALUES(${scope},${day},${percent},${actor.id})
      ON CONFLICT DO NOTHING RETURNING effective`;
    return rows.length === 1;
  }
  if (!store || (!actor.isDirector && !actor.stores.includes(store))) return false;
  if (action === 'radius' && actor.isDirector) {
    if (!data.has('enforce')) {
      await sql`DELETE FROM hr_roster_radius WHERE scope=${scope} AND store_id=${store}`;
      return true;
    }
    const point = coordinates(get('lat'), get('lng'), '1');
    const metres = formId(get('metres'));
    if (!point || !metres || metres > 10000) return false;
    await sql`INSERT INTO hr_roster_radius VALUES(${scope},${store},${point.lat},${point.lng},${metres})
     ON CONFLICT(scope,store_id) DO UPDATE SET lat=excluded.lat,lng=excluded.lng,metres=excluded.metres`;
    return true;
  }
  if (action === 'coverage') {
    const weekday = formId(get('weekday')),
      opens = get('opens'),
      closes = get('closes'),
      minimum = Number(get('minimum'));
    if (
      !weekday ||
      weekday > 7 ||
      clockMinutes(opens) === null ||
      !get('minimum') ||
      !Number.isInteger(minimum) ||
      minimum < 0 ||
      minimum > 999
    )
      return false;
    if (minimum === 0) {
      await sql`DELETE FROM hr_coverage WHERE scope=${scope} AND store_id=${store} AND weekday=${weekday} AND opens=${opens}`;
      return true;
    }
    if (clockMinutes(closes) === null || closes <= opens) return false;
    await sql`INSERT INTO hr_coverage VALUES(${scope},${store},${weekday},${opens},${closes},${minimum})
      ON CONFLICT(scope,store_id,weekday,opens) DO UPDATE SET closes=excluded.closes,minimum=excluded.minimum`;
    return true;
  }
  if (action === 'entry' && actor.isDirector && isDate(day) && day <= dublinDate()) {
    const person = formId(get('person')),
      reference = get('reference'),
      hours = get('hours');
    if (
      !person ||
      !reference ||
      /^Payroll #/i.test(reference) ||
      reference.length > 100 ||
      !/^\d{1,5}(\.\d{1,2})?$/.test(hours) ||
      Number(hours) <= 0
    )
      return false;
    const delta = get('direction') === 'credit' ? Number(hours) : -Number(hours);
    const current = (await balances(actor, store)).find((r) => r.id === person);
    if (
      !current?.cutoff ||
      day <= current.cutoff ||
      current.balance == null ||
      Number(current.balance) + delta < 0
    )
      return false;
    const [, rows] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(56431947,${person}::int)`,
      sql`INSERT INTO hr_holiday_entries(scope,person_id,day,reference,hours,created_by)
     SELECT ${scope},id,${day}::date,${reference},${delta},${actor.id} FROM hr_people
     WHERE id=${person} AND store_id=${store} AND archived_at IS NULL
     AND (SELECT count(*) FROM hr_holiday_entries WHERE scope=${scope} AND person_id=${person} AND day>${current.cutoff}::date)=${current.revision}
     ON CONFLICT DO NOTHING RETURNING reference`,
    ]);
    return rows.length === 1;
  }
  return false;
}

export function coordinates(lat: string, lng: string, accuracy: string) {
  const point = { lat: Number(lat), lng: Number(lng), accuracy: Number(accuracy) };
  if (
    !lat.trim() ||
    !lng.trim() ||
    !accuracy.trim() ||
    !Object.values(point).every(Number.isFinite) ||
    Math.abs(point.lat) > 90 ||
    Math.abs(point.lng) > 180 ||
    point.accuracy <= 0
  )
    return undefined;
  return point;
}

export async function balances(actor: HrActor, store: number | null) {
  if (store ? !actor.isDirector : !actor.personId) return [];
  await workforceInputsDatabase();
  const sql = await rosterDatabase();
  return balanceQuery(sql, store, actor.personId);
}

export function balanceQuery(
  sql: Awaited<ReturnType<typeof rosterDatabase>>,
  store: number | null,
  person: number | null,
  ids: number[] = [],
) {
  const today = dublinDate();
  return sql`WITH base AS (
   SELECT p.id,p.name,i.holiday_remaining AS opening,i.week_start+6 AS cutoff
   FROM hr_people p LEFT JOIN LATERAL (
     SELECT holiday_remaining,week_start FROM hr_workforce_inputs WHERE person_id=p.id
       AND holiday_remaining IS NOT NULL AND week_start+6<${today}::date ORDER BY week_start DESC LIMIT 1
   ) i ON true
   WHERE CASE WHEN ${ids.length > 0} THEN p.id=ANY(${ids}::int[])
      WHEN ${Boolean(store)} THEN p.store_id=${store} AND p.archived_at IS NULL
      ELSE p.id=${person} AND p.archived_at IS NULL END
 )
 SELECT b.id,b.name,b.opening,b.cutoff::text,earn.accrued,earn.unrated,entries.delta,entries.details,entries.revision,
   CASE WHEN earn.unrated=0 THEN b.opening+earn.accrued+entries.delta END AS balance
 FROM base b CROSS JOIN LATERAL (
   SELECT round(coalesce(sum((round(extract(epoch from (r.clock_out-r.clock_in))/60)-r.unpaid)*a.percent/6000),0),2) AS accrued,
    count(*) FILTER(WHERE a.percent IS NULL)::int AS unrated
   FROM hr_roster_shifts r LEFT JOIN LATERAL (
     SELECT percent FROM hr_accrual_rates WHERE scope=${scope} AND effective<=(r.starts AT TIME ZONE 'Europe/Dublin')::date
       ORDER BY effective DESC LIMIT 1
   ) a ON true WHERE r.scope=${scope} AND r.person_id=b.id AND r.approved_at IS NOT NULL AND r.cancelled_at IS NULL
     AND (r.starts AT TIME ZONE 'Europe/Dublin')::date>b.cutoff
 ) earn CROSS JOIN LATERAL (
   SELECT count(*)::int AS revision,coalesce(sum(hours),0) AS delta,jsonb_agg(jsonb_build_object('date',day,'hours',hours,'ref',reference) ORDER BY day DESC) AS details
   FROM hr_holiday_entries WHERE scope=${scope} AND person_id=b.id AND day>b.cutoff
 ) entries ORDER BY b.name`;
}

export async function coverage(actor: HrActor, store: number, week: string) {
  if (!actor.isDirector && !actor.stores.includes(store)) return [];
  const sql = await rosterDatabase();
  // Split each requirement at every shift boundary, including overnight carry-ins.
  return sql`WITH targets AS (
   SELECT weekday,opens,closes,minimum,
    (${week}::date+(weekday-1)+opens) AT TIME ZONE 'Europe/Dublin' AS lo,
    (${week}::date+(weekday-1)+closes) AT TIME ZONE 'Europe/Dublin' AS hi
   FROM hr_coverage WHERE scope=${scope} AND store_id=${store}
 ), shifts AS (
   SELECT starts,ends,published_at FROM hr_roster_shifts WHERE scope=${scope} AND store_id=${store}
     AND cancelled_at IS NULL AND ends>=(SELECT min(lo) FROM targets) AND starts<(SELECT max(hi) FROM targets)
 ), points AS (
   SELECT t.*,boundary FROM targets t CROSS JOIN LATERAL (
     SELECT lo AS boundary UNION SELECT starts FROM shifts WHERE starts>lo AND starts<hi
     UNION SELECT ends FROM shifts WHERE ends>lo AND ends<hi
   ) edges
 ), counts AS (
   SELECT p.*,count(s.starts)::int AS planned,count(s.published_at)::int AS published
   FROM points p LEFT JOIN shifts s ON s.starts<=boundary AND s.ends>boundary GROUP BY weekday,opens,closes,minimum,lo,hi,boundary
 )
 SELECT weekday,to_char(opens,'HH24:MI') AS opens,to_char(closes,'HH24:MI') AS closes,minimum,
    min(planned) AS planned,min(published) AS published,
    to_char(min(boundary) FILTER(WHERE published<minimum) AT TIME ZONE 'Europe/Dublin','HH24:MI') AS gap
 FROM counts GROUP BY weekday,opens,closes,minimum ORDER BY weekday,opens`;
}
