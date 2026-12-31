import 'server-only';
import { scope } from '@/lib/companyServer';
import type { HrActor } from '@/lib/hrAccess';
import { rosterDatabase, saveDrafts, type Slot, type Shift } from '@/lib/hrRosterDb';
import { attendancePeriods } from '@/lib/hrAttendance';
import { dublinDate } from '@/lib/hrTypes';
import { formId, isDate } from '@/lib/peopleDevelopmentDb';

function managesStore(actor: HrActor, store: number) {
  return actor.isDirector || actor.stores.includes(store);
}

export function offset(date: string, days: number) {
  const value = new Date(date);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function lateMinutes(shift: Shift) {
  if (!shift.clock_in || shift.correction) return null;
  return Math.max(
    0,
    Math.floor(Date.parse(shift.clock_in) / 60000) - Math.floor(Date.parse(shift.starts) / 60000),
  );
}

export async function planAction(actor: HrActor, data: FormData) {
  const field = (name: string) => String(data.get(name) ?? '');
  const action = field('action');
  const store = formId(field('store'));
  const id = formId(field('id'));
  const week = field('week');
  const day = field('day');
  if (!isDate(week) || attendancePeriods(week).weekStart !== week || (store && !managesStore(actor, store)))
    return false;
  const sql = await rosterDatabase();
  if (action === 'holiday' && !store && actor.personId) {
    const end = field('end');
    if (!isDate(day) || !isDate(end) || day < dublinDate() || day > end) return false;
    const [, rows] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(56431946,0)`,
      sql`INSERT INTO hr_roster_leave(scope,person_id,first_day,last_day)
      SELECT ${scope},p.id,${day}::date,${end}::date FROM hr_people p
      WHERE p.id=${actor.personId} AND p.archived_at IS NULL AND NOT EXISTS
      (SELECT 1 FROM hr_roster_leave WHERE scope=${scope} AND person_id=p.id
       AND status IN ('pending','approved') AND last_day>=${day} AND first_day<=${end}) RETURNING id`,
    ]);
    return rows.length === 1;
  }
  if (id && ['grant', 'decline', 'retract'].includes(action)) {
    const own = action === 'retract';
    if (own ? store || !actor.personId : !store) return false;
    const status = own ? 'withdrawn' : action === 'grant' ? 'approved' : 'declined';
    const [, rows] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(56431946,0)`,
      sql`UPDATE hr_roster_leave l SET status=${status},reviewed_at=now(),reviewed_by=${actor.id}
       FROM hr_people p WHERE l.id=${id} AND l.person_id=p.id AND p.archived_at IS NULL
       AND l.scope=${scope} AND l.status='pending'
       AND CASE WHEN ${own} THEN p.id=${actor.personId} ELSE p.user_id IS DISTINCT FROM ${actor.id}
         AND (p.store_id=${store} OR (${actor.isDirector} AND p.store_id IS NULL)) END
       AND (${action !== 'grant'} OR NOT EXISTS (SELECT 1 FROM hr_roster_shifts r
         WHERE r.scope=l.scope AND r.person_id=p.id AND r.cancelled_at IS NULL
         AND r.starts < (l.last_day+1)::timestamp AT TIME ZONE 'Europe/Dublin'
         AND r.ends > l.first_day::timestamp AT TIME ZONE 'Europe/Dublin')) RETURNING l.id`,
    ]);
    return rows.length === 1;
  }
  if (!store) return false;
  if (action === 'budget' && actor.isDirector) {
    const amount = field('amount');
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(amount)) return false;
    await sql`INSERT INTO hr_roster_budgets VALUES(${scope},${store},${week},${Math.round(Number(amount) * 100)},${actor.id})
     ON CONFLICT(scope,store_id,week) DO UPDATE SET cents=excluded.cents,updated_by=excluded.updated_by`;
    return true;
  }
  if (action === 'move' && id) {
    const person = formId(field('person')),
      version = formId(field('version'));
    if (!person || !version || !isDate(day) || day < dublinDate() || day < week || day > offset(week, 6))
      return false;
    const [shift] = await sql`SELECT to_char(starts AT TIME ZONE 'Europe/Dublin','HH24:MI') AS arrival,
      to_char(ends AT TIME ZONE 'Europe/Dublin','HH24:MI') AS finish,planned_unpaid AS planned
      FROM hr_roster_shifts WHERE scope=${scope} AND store_id=${store} AND id=${id}
      AND version=${version} AND published_at IS NULL AND cancelled_at IS NULL`;
    if (!shift) return false;
    return saveDrafts(
      actor,
      store,
      [{ person, day, arrival: shift.arrival, finish: shift.finish, planned: shift.planned }],
      { id, version },
    );
  }
  if (!['template', 'copy', 'apply'].includes(action)) return false;
  const source = action === 'copy' ? offset(week, -7) : week;
  type Pattern = Omit<Slot, 'day'> & { weekday: number };
  let slots: Pattern[];
  if (action === 'apply') {
    const [template] = await sql`SELECT slots FROM hr_roster_templates WHERE scope=${scope}
     AND store_id=${store} AND id=${formId(field('template'))}`;
    if (!template) return false;
    slots = template.slots;
  } else {
    slots =
      (await sql`SELECT person_id AS person,(starts AT TIME ZONE 'Europe/Dublin')::date-${source}::date AS weekday,
     to_char(starts AT TIME ZONE 'Europe/Dublin','HH24:MI') AS arrival,
     to_char(ends AT TIME ZONE 'Europe/Dublin','HH24:MI') AS finish,planned_unpaid AS planned
     FROM hr_roster_shifts WHERE scope=${scope} AND store_id=${store} AND cancelled_at IS NULL
     AND (starts AT TIME ZONE 'Europe/Dublin')::date BETWEEN ${source}::date AND ${source}::date+6`) as Pattern[];
  }
  if (!slots.length) return false;
  if (action === 'template') {
    const title = field('title').trim();
    if (!title || title.length > 80) return false;
    const rows = await sql`INSERT INTO hr_roster_templates(scope,store_id,title,slots,created_by)
     VALUES(${scope},${store},${title},${JSON.stringify(slots)}::jsonb,${actor.id}) ON CONFLICT DO NOTHING RETURNING id`;
    return rows.length === 1;
  }
  return saveDrafts(
    actor,
    store,
    slots.map((slot) => ({ ...slot, day: offset(week, slot.weekday) })),
  );
}

export async function planningData(actor: HrActor, store: number | null, week: string) {
  if (store && !managesStore(actor, store)) throw new Error('Store unavailable');
  const sql = await rosterDatabase();
  const [leave, templates, budgets] = await Promise.all([
    sql`SELECT l.id,p.name,l.person_id,l.first_day::text,l.last_day::text,l.status,
    EXISTS(SELECT 1 FROM hr_roster_shifts r WHERE r.scope=l.scope AND r.person_id=p.id AND r.cancelled_at IS NULL
      AND r.starts < (l.last_day+1)::timestamp AT TIME ZONE 'Europe/Dublin'
      AND r.ends > l.first_day::timestamp AT TIME ZONE 'Europe/Dublin') AS conflict
    FROM hr_roster_leave l JOIN hr_people p ON p.id=l.person_id
    WHERE l.scope=${scope} AND p.archived_at IS NULL
    AND CASE WHEN ${Boolean(store)} THEN (p.store_id=${store} OR (${actor.isDirector} AND p.store_id IS NULL))
       ELSE l.person_id=${actor.personId} END
    AND (l.status='pending' OR l.last_day>=least(${week}::date,${dublinDate()}::date))
    ORDER BY l.status='pending' DESC,l.first_day`,
    store
      ? sql`SELECT id,title FROM hr_roster_templates WHERE scope=${scope} AND store_id=${store} ORDER BY title`
      : [],
    store && actor.isDirector
      ? sql`SELECT cents FROM hr_roster_budgets WHERE scope=${scope} AND store_id=${store} AND week=${week}`
      : [],
  ]);
  return { leave, templates, budget: budgets[0]?.cents as number | undefined };
}

export async function liveTeam(actor: HrActor, store: number) {
  if (!managesStore(actor, store)) return null;
  const sql = await rosterDatabase();
  return sql`SELECT r.id,p.name,CASE WHEN on_break IS NOT NULL THEN 'On break'
    WHEN clock_in IS NULL THEN 'No clock-in' WHEN ends<=now() THEN 'Check clock-out' ELSE 'Working' END AS status
   FROM hr_roster_shifts r JOIN hr_people p ON p.id=r.person_id
   WHERE r.scope=${scope} AND r.store_id=${store} AND r.published_at IS NOT NULL AND cancelled_at IS NULL
    AND clock_out IS NULL AND (clock_in IS NOT NULL OR (starts<=now() AND ends>now()))
   ORDER BY p.name`;
}
