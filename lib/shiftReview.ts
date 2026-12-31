import { notifyShifts } from '@/lib/rosterPush';
import 'server-only';
import { scope } from '@/lib/companyServer';
import type { HrActor } from '@/lib/hrAccess';
import { rosterDatabase, type Shift } from '@/lib/hrRosterDb';
import { dublinDate } from '@/lib/hrTypes';
import { formId, isDate } from '@/lib/peopleDevelopmentDb';

export function paidMinutes(shift: Shift) {
  if (!shift.clock_in || !shift.clock_out || !shift.approved_at || shift.unpaid === null) return null;
  return Math.round((Date.parse(shift.clock_out) - Date.parse(shift.clock_in)) / 60000) - shift.unpaid;
}

export function plannedMinutes(shift: Shift) {
  return Math.round((Date.parse(shift.ends) - Date.parse(shift.starts)) / 60000) - shift.planned_unpaid;
}

export function minutesField(value: string) {
  return /^\d{1,4}$/.test(value) && Number(value) <= 1440 ? Number(value) : null;
}

export async function reviewAction(actor: HrActor, data: FormData) {
  const field = (key: string) => String(data.get(key) ?? '');
  const action = field('action');
  const id = formId(field('id'));
  const version = formId(field('version'));
  const store = formId(field('store'));
  const person = actor.personId;
  const sql = await rosterDatabase();
  if (store && !actor.isDirector && !actor.stores.includes(store)) return false;
  if (!store && !person) return false;
  const day = field('day');
  if (!store && ['away', 'available', 'clearSeries'].includes(action)) {
    const until = field('until') || day;
    if (
      !isDate(day) ||
      day < dublinDate() ||
      !isDate(until) ||
      until < day ||
      Date.parse(until) - Date.parse(day) > 366 * 86400000
    )
      return false;
    const [, rows] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(56431946,0)`,
      action === 'away'
        ? sql`WITH dates AS (SELECT d::date AS workday FROM generate_series(${day}::timestamp,${until}::timestamp,interval '7 days') d),
          batch AS (SELECT CASE WHEN ${until !== day} THEN gen_random_uuid() END AS token)
          INSERT INTO hr_unavailable(scope,person_id,day,series)
          SELECT ${scope},${person}::int,workday,token FROM dates,batch
          WHERE NOT EXISTS (SELECT 1 FROM hr_roster_shifts r JOIN dates x
            ON r.starts<(x.workday+1)::timestamp AT TIME ZONE 'Europe/Dublin'
              AND r.ends>x.workday::timestamp AT TIME ZONE 'Europe/Dublin'
            WHERE r.scope=${scope} AND r.person_id=${person} AND r.cancelled_at IS NULL)
          ON CONFLICT DO NOTHING RETURNING day`
        : sql`DELETE FROM hr_unavailable WHERE scope=${scope} AND person_id=${person} AND day>=${day}
          AND CASE WHEN ${action === 'clearSeries'} THEN series=(SELECT series FROM hr_unavailable
            WHERE scope=${scope} AND person_id=${person} AND day=${day}) ELSE day=${day} END RETURNING day`,
    ]);
    return rows.length > 0;
  }
  const [row] = await sql`SELECT person_id,store_id,swap_id,swap_state,correction FROM hr_roster_shifts
    WHERE scope=${scope} AND id=${id} AND version=${version} AND cancelled_at IS NULL
      AND CASE WHEN ${Boolean(store)} THEN store_id=${store} ELSE person_id=${person} AND published_at IS NOT NULL END`;
  if (!row) return false;
  // Every mutation compares the displayed revision, including double taps and stale reviews.
  if (!store && (action === 'break' || action === 'resume')) {
    const begin = action === 'break';
    const rows = await sql`UPDATE hr_roster_shifts SET version=version+1,
      breaks=CASE WHEN ${begin} THEN breaks ELSE breaks || jsonb_build_object('start',on_break,'end',now()) END,
      on_break=CASE WHEN ${begin} THEN now() END
      WHERE scope=${scope} AND id=${id} AND version=${version} AND cancelled_at IS NULL
      AND clock_in IS NOT NULL AND clock_out IS NULL AND correction IS NULL AND (on_break IS NULL)=${begin}
      RETURNING id`;
    return rows.length === 1;
  }
  if (action === 'rate' && store && actor.isDirector) {
    const rate = field('rate');
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(rate) || Number(rate) <= 0) return false;
    const rows =
      await sql`UPDATE hr_roster_shifts SET rate_cents=${Math.round(Number(rate) * 100)}, version=version+1,
      history=history || jsonb_build_object('by',${actor.id}::int,'at',now(),'oldRate',rate_cents)
      WHERE scope=${scope} AND id=${id} AND version=${version} AND cancelled_at IS NULL RETURNING id`;
    return rows.length === 1;
  }
  if (['swap', 'accept', 'withdraw', 'exchange'].includes(action)) {
    const code = field('partner').trim().toLowerCase();
    let other = row.swap_id;
    if (action === 'swap') {
      if (store || !/^[0-9a-f]{12}$/.test(code)) return false;
      const matches = await sql`SELECT id FROM hr_roster_shifts WHERE scope=${scope}
        AND store_id=${row.store_id} AND swap_code=${code} AND cancelled_at IS NULL AND published_at IS NOT NULL`;
      if (matches.length !== 1) return false;
      other = matches[0].id;
    }
    if (!other || other === id) return false;
    const manager = Boolean(store);
    const exchange = action === 'exchange';
    const request = action === 'swap';
    const withdraw = action === 'withdraw';
    if (manager !== exchange && !withdraw) return false;
    if (action === 'accept' && row.swap_state !== 'received') return false;
    if (exchange && row.swap_state !== 'accepted') return false;
    // Lock both shifts before checking that each employee can take the opposite slot.
    const [, locked, rows] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(56431946,0)`,
      sql`SELECT id FROM hr_roster_shifts WHERE scope=${scope} AND id IN (${id},${other}) ORDER BY id FOR UPDATE`,
      sql`WITH pair AS (
        SELECT r.* FROM hr_roster_shifts r WHERE r.scope=${scope} AND r.id IN (${id},${other})
          AND r.store_id=${row.store_id} AND r.cancelled_at IS NULL AND r.published_at IS NOT NULL
          AND r.clock_in IS NULL AND r.correction IS NULL AND (${withdraw} OR r.starts > now())
          AND (r.id<>${id} OR r.version=${version})
          AND CASE WHEN ${request} THEN r.swap_id IS NULL AND (r.id=${id} OR r.swap_code=${code}) ELSE r.swap_id IN (${id},${other}) END
      ), eligible AS (
        SELECT a.id,b.person_id FROM pair a JOIN pair b ON a.id<>b.id AND a.person_id<>b.person_id
        JOIN hr_people p ON p.id=b.person_id
        WHERE ${withdraw} OR (p.archived_at IS NULL AND (p.store_id=a.store_id OR a.store_id=ANY(p.secondary_store_ids))
          AND (p.start_date IS NULL OR p.start_date <= (a.starts AT TIME ZONE 'Europe/Dublin')::date)
          AND NOT EXISTS (SELECT 1 FROM hr_roster_leave l WHERE l.scope=a.scope AND l.person_id=b.person_id
            AND l.status='approved' AND l.first_day<(a.ends AT TIME ZONE 'Europe/Dublin')
            AND l.last_day>=(a.starts AT TIME ZONE 'Europe/Dublin')::date)
          AND NOT EXISTS (SELECT 1 FROM hr_unavailable u WHERE u.scope=a.scope AND u.person_id=b.person_id
            AND u.day BETWEEN (a.starts AT TIME ZONE 'Europe/Dublin')::date
            AND ((a.ends-interval '1 microsecond') AT TIME ZONE 'Europe/Dublin')::date)
          AND NOT EXISTS (SELECT 1 FROM hr_roster_shifts x WHERE x.scope=a.scope AND x.person_id=b.person_id
            AND x.id<>b.id AND x.cancelled_at IS NULL AND x.starts<a.ends AND x.ends>a.starts))
      )
      UPDATE hr_roster_shifts r SET version=r.version+1,
        history=history || jsonb_build_object('by',${actor.id}::int,'at',now(),'action',${action}::text,'person',r.person_id,'partner',e.person_id),
        swap_code=left(replace(gen_random_uuid()::text,'-',''),12),
        swap_id=CASE WHEN ${withdraw || exchange} THEN NULL WHEN r.id=${id} THEN ${other}::int ELSE ${id}::int END,
        swap_state=CASE WHEN ${withdraw || exchange} THEN NULL WHEN ${!request} THEN 'accepted'
          WHEN r.id=${id} THEN 'sent' ELSE 'received' END,
        person_id=CASE WHEN ${exchange} THEN e.person_id ELSE r.person_id END,
        rate_cents=CASE WHEN ${exchange} THEN NULL ELSE rate_cents END
      FROM eligible e WHERE r.id=e.id AND (SELECT count(*) FROM eligible)=2
        AND (NOT ${exchange} OR NOT EXISTS (SELECT 1 FROM pair WHERE person_id=${person}::int))
      RETURNING r.id`,
    ]);
    if (exchange && rows.length === 2)
      await notifyShifts(
        rows.map((r) => Number(r.id)),
        'exchanged',
      ).catch(() => console.warn('Roster alerts unavailable'));
    return locked.length === 2 && rows.length === 2;
  }
  const unpaid = minutesField(field('unpaid'));
  if (!store && action === 'correct') {
    const start = field('start');
    const end = field('end');
    const reason = field('reason').trim();
    if (
      unpaid === null ||
      !reason ||
      reason.length > 250 ||
      ![start, end].every((t) => /^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(t))
    )
      return false;
    const rows = await sql`WITH times AS (SELECT ${start}::timestamp AT TIME ZONE 'Europe/Dublin' AS a,
      ${end}::timestamp AT TIME ZONE 'Europe/Dublin' AS b)
      UPDATE hr_roster_shifts SET version=version+1,
        correction=jsonb_build_object('start',a,'end',b,'reason',${reason}::text,'unpaid',${unpaid}::int,'at',now(),'by',${actor.id}::int)
      FROM times WHERE scope=${scope} AND id=${id} AND version=${version} AND cancelled_at IS NULL
        AND approved_at IS NULL AND correction IS NULL AND swap_id IS NULL AND starts<=now()
        AND a AT TIME ZONE 'Europe/Dublin'=${start}::timestamp AND b AT TIME ZONE 'Europe/Dublin'=${end}::timestamp
        AND (a AT TIME ZONE 'Europe/Dublin')::date=(starts AT TIME ZONE 'Europe/Dublin')::date
        AND b<=now() AND b>a+make_interval(mins=>${unpaid}) AND b<=a+interval '25 hours' RETURNING id`;
    return rows.length === 1;
  }
  if (!store || row.person_id === person) return false;
  if (action === 'reject') {
    const rows = await sql`UPDATE hr_roster_shifts SET version=version+1,
      history=history || jsonb_build_object('rejected',correction,'by',${actor.id}::int,'at',now()),correction=NULL
      WHERE scope=${scope} AND id=${id} AND version=${version} AND correction IS NOT NULL RETURNING id`;
    return rows.length === 1;
  }
  if (action !== 'approve' || (!row.correction && unpaid === null)) return false;
  const [, rows] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431946,${row.person_id}::int)`,
    sql`WITH proposed AS (
      SELECT coalesce((correction->>'start')::timestamptz,clock_in) AS a,
        coalesce((correction->>'end')::timestamptz,clock_out) AS b,
        coalesce((correction->>'unpaid')::int,${unpaid}::int) AS mins
      FROM hr_roster_shifts WHERE id=${id} AND scope=${scope}
    )
    UPDATE hr_roster_shifts r SET version=version+1, clock_in=a,clock_out=b,unpaid=mins,on_break=NULL,
      approved_at=now(),approved_by=${actor.id},correction=NULL,
      history=history || jsonb_build_object('approved',correction,'originalIn',clock_in,'originalOut',clock_out,'openBreak',on_break,'at',now(),'by',${actor.id}::int)
    FROM proposed WHERE r.id=${id} AND scope=${scope} AND version=${version} AND cancelled_at IS NULL
      AND published_at IS NOT NULL AND approved_at IS NULL AND b<=now() AND b>a+make_interval(mins=>mins)
      AND NOT EXISTS (SELECT 1 FROM hr_roster_shifts x WHERE x.scope=r.scope AND x.id<>r.id AND x.person_id=r.person_id
        AND x.clock_in<b AND (x.clock_out IS NULL OR x.clock_out>a))
    RETURNING r.id`,
  ]);
  return rows.length === 1;
}
