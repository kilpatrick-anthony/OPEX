import 'server-only';
import { scope } from '@/lib/companyServer';
import type { HrActor } from '@/lib/hrAccess';
import { payDatabase } from '@/lib/payWeek';
import { isDate, formId } from '@/lib/peopleDevelopmentDb';
import { attendancePeriods } from '@/lib/hrAttendance';

let ready: Promise<unknown> | undefined;
async function database() {
  const sql = await payDatabase();
  ready ??= sql
    .transaction([
      sql`SELECT pg_advisory_xact_lock(56431973)`,
      sql`CREATE TABLE IF NOT EXISTS hr_pay_questions(
 id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,scope text NOT NULL,
 person_id int NOT NULL REFERENCES hr_people(id),week_start date NOT NULL,topic text NOT NULL,
 messages jsonb NOT NULL,state text NOT NULL CHECK(state IN ('open','answered','resolved')),
 updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(scope,person_id,week_start,topic))`,
      sql`CREATE TABLE IF NOT EXISTS hr_inbox_reads(
 scope text,user_id int REFERENCES users(id),event text,seen_at timestamptz DEFAULT now(),
 PRIMARY KEY(scope,user_id,event))`,
    ])
    .catch((e) => {
      ready = undefined;
      throw e;
    });
  await ready;
  return sql;
}

export const topics = ['Hours', 'Holiday pay', 'Sick pay', 'Rate of pay', 'Payslip', 'Other'];
export type Message = { name: string; body: string; at: string; payroll: boolean; resolved: boolean };
export async function question(actor: HrActor, id: number) {
  const sql = await database();
  const [row] = await sql`SELECT q.id,q.topic,q.week_start::text,q.messages,q.state,p.name,q.person_id
 FROM hr_pay_questions q JOIN hr_people p ON p.id=q.person_id
 WHERE q.scope=${scope} AND q.id=${id} AND (${actor.isDirector} OR q.person_id=${actor.personId})`;
  return row as
    | {
        id: number;
        topic: string;
        week_start: string;
        messages: Message[];
        state: string;
        name: string;
        person_id: number;
      }
    | undefined;
}

export async function writeQuestion(actor: HrActor, data: FormData) {
  const get = (key: string) => String(data.get(key) ?? '').trim();
  const body = get('body'),
    action = get('action');
  if (!body || body.length > 2000 || !['ask', 'reply', 'resolve'].includes(action)) return null;
  const sql = await database();
  const message = (payroll: boolean) => sql`jsonb_build_array(jsonb_build_object(
 'name',${actor.name}::text,'user',${actor.id}::int,'at',now(),'body',${body}::text,
 'payroll',${payroll}::boolean,'resolved',${action === 'resolve'}::boolean))`;
  if (action === 'ask') {
    const date = get('date'),
      topic = get('topic');
    if (!actor.personId || !topics.includes(topic) || !isDate(date) || !/^20\d\d-/.test(date)) return null;
    const { weekStart } = attendancePeriods(date);
    const [row] = await sql`INSERT INTO hr_pay_questions(scope,person_id,week_start,topic,messages,state)
 VALUES(${scope},${actor.personId},${weekStart},${topic},${message(false)},'open')
 ON CONFLICT DO NOTHING RETURNING id`;
    if (row) return { id: row.id, result: 'saved' };
    const [existing] =
      await sql`SELECT id FROM hr_pay_questions WHERE scope=${scope} AND person_id=${actor.personId}
 AND week_start=${weekStart} AND topic=${topic}`;
    return { id: existing.id, result: 'existing' };
  }
  const id = formId(get('id')),
    version = formId(get('version'));
  if (!id || !version) return null;
  const thread = await question(actor, id);
  if (!thread) return null;
  const payroll = thread.person_id !== actor.personId;
  if (action === 'resolve' && (!payroll || thread.state === 'resolved')) return null;
  const state = action === 'resolve' ? 'resolved' : payroll ? 'answered' : 'open';
  const rows =
    await sql`UPDATE hr_pay_questions SET messages=messages||${message(payroll)},updated_at=now(),state=${state}
 WHERE scope=${scope} AND id=${id} AND jsonb_array_length(messages)=${version}
 AND (person_id=${actor.personId} OR ${actor.isDirector}) RETURNING id`;
  return { id, result: rows.length ? 'saved' : 'stale' };
}

// Compute current actions from their source records so a withdrawal or decision clears everyone's queue.
export async function inbox(actor: HrActor) {
  const sql = await database();
  const director = actor.isDirector,
    person = actor.personId;
  const [runs, roster, threads, updates] = await sql.transaction([
    sql`SELECT id,week_start::text,company FROM hr_pay_runs WHERE scope=${scope} AND ${director}
 AND status='pending' AND submitted_by<>${actor.id} ORDER BY week_start,id`,
    sql`WITH tasks AS (
 SELECT 'Holiday requests' AS label,p.store_id,l.first_day AS day
 FROM hr_roster_leave l JOIN hr_people p ON p.id=l.person_id
 WHERE l.scope=${scope} AND l.status='pending' AND p.archived_at IS NULL AND p.user_id IS DISTINCT FROM ${actor.id}
 UNION ALL
 SELECT CASE WHEN r.swap_state='accepted' THEN 'Shift swaps' WHEN r.correction IS NOT NULL THEN 'Clock corrections' ELSE 'Hours to approve' END,
 r.store_id,(r.starts AT TIME ZONE 'Europe/Dublin')::date
 FROM hr_roster_shifts r WHERE r.scope=${scope} AND r.cancelled_at IS NULL AND r.published_at IS NOT NULL
 AND r.person_id IS DISTINCT FROM ${person} AND ((r.swap_state='accepted' AND r.id<r.swap_id AND r.starts>now()
 AND EXISTS(SELECT 1 FROM hr_roster_shifts b WHERE b.id=r.swap_id AND b.scope=r.scope AND b.cancelled_at IS NULL AND b.person_id IS DISTINCT FROM ${person} AND b.starts>now()))
 OR (r.swap_state IS NULL AND r.approved_at IS NULL AND (r.correction IS NOT NULL OR r.clock_out IS NOT NULL)))
 UNION ALL
 SELECT 'Open shift requests',o.store_id,(o.starts AT TIME ZONE 'Europe/Dublin')::date
 FROM hr_open_shifts o JOIN hr_shift_claims c ON c.offer=o.id
 WHERE o.scope=${scope} AND o.starts>now() AND o.closed_at IS NULL AND c.withdrawn_at IS NULL
 AND c.declined_by IS NULL AND c.person_id IS DISTINCT FROM ${person})
 SELECT t.label,s.id,CASE WHEN t.store_id IS NULL THEN 'Field based' ELSE s.name END AS name,date_trunc('week',day::timestamp)::date::text AS week,count(*)::int AS total
 FROM tasks t JOIN stores s ON s.id=coalesce(t.store_id,(SELECT min(id) FROM stores WHERE isactive)) AND s.isactive
 WHERE ${director} OR t.store_id=ANY(${actor.stores}::int[]) GROUP BY t.label,t.store_id,s.id,s.name,week ORDER BY week,s.name,t.label`,
    sql`SELECT q.id,q.topic,q.state,q.week_start::text,p.name,q.person_id,
 q.person_id IS NOT DISTINCT FROM ${person} AS own,
 q.state='open' AND q.person_id IS DISTINCT FROM ${person} AS waiting
 FROM hr_pay_questions q JOIN hr_people p ON p.id=q.person_id
 WHERE q.scope=${scope} AND (${director} OR q.person_id=${person}) ORDER BY q.updated_at DESC`,
    sql`WITH events AS (
 SELECT 'slip-'||s.id AS event,'Payslip available' AS label,r.week_start AS week,'/hr/payslips' AS href,s.posted_at AS created
 FROM hr_pay_slips s JOIN hr_pay_runs r ON r.id=s.run_id WHERE r.scope=${scope} AND r.status='approved'
 AND s.person_id=${person} AND s.withdrawn_at IS NULL
 UNION ALL
 SELECT 'withdrawn-'||s.id,'Payslip withdrawn',r.week_start,'/hr/payslips',coalesce(s.withdrawn_at,r.reversed_at)
 FROM hr_pay_slips s JOIN hr_pay_runs r ON r.id=s.run_id
 WHERE r.scope=${scope} AND s.person_id=${person} AND (s.withdrawn_at IS NOT NULL OR r.status='reversed')
 AND NOT EXISTS(SELECT 1 FROM hr_pay_slips newer WHERE newer.run_id=r.id AND newer.person_id=s.person_id AND newer.id>s.id)
 UNION ALL
 SELECT 'run-'||id||'-'||status,'Payroll '||status,week_start,'/hr/payroll/history?id='||id,coalesce(reversed_at,reviewed_at)
 FROM hr_pay_runs WHERE scope=${scope} AND ${director} AND status<>'pending'
 AND (submitted_by=${actor.id} OR (status='reversed' AND reviewed_by=${actor.id}))
 UNION ALL
 SELECT 'query-'||id||'-'||jsonb_array_length(messages),topic||CASE state WHEN 'resolved' THEN ' · Query resolved' ELSE ' · Payroll replied' END,
 week_start,'/hr/inbox?id='||id,updated_at FROM hr_pay_questions WHERE scope=${scope} AND person_id=${person} AND state<>'open')
 SELECT e.event,e.label,e.week::text,e.href FROM events e WHERE NOT EXISTS(
 SELECT 1 FROM hr_inbox_reads u WHERE u.scope=${scope} AND u.user_id=${actor.id} AND u.event=e.event) ORDER BY created DESC`,
  ]);
  const reviews =
    runs.length + threads.filter((t) => t.waiting).length + roster.reduce((n, r) => n + Number(r.total), 0);
  return { runs, roster, threads, updates, reviews };
}

export async function markRead(actor: HrActor, event: string) {
  if (!event || event.length > 80 || !(await inbox(actor)).updates.some((u) => u.event === event)) return;
  const sql = await database();
  await sql`INSERT INTO hr_inbox_reads(scope,user_id,event) VALUES(${scope},${actor.id},${event}) ON CONFLICT DO NOTHING`;
}
