import 'server-only';
import sharp from 'sharp';
import { scope } from '@/lib/companyServer';
import { hrDatabase } from '@/lib/hrDb';
import type { HrActor } from '@/lib/hrAccess';
import { formId, textField, isDate } from '@/lib/peopleDevelopmentDb';
import { dublinDate } from '@/lib/hrTypes';
import { PHOTO_MAX_EDGE, PHOTO_UPLOAD_BYTES } from '@/lib/oakerPhotos';

type Sql = Awaited<ReturnType<typeof hrDatabase>>;
let ready: Promise<unknown> | undefined;
async function database() {
  const sql = await hrDatabase();
  ready ??= sql
    .transaction([
      sql`SELECT pg_advisory_xact_lock(56431977)`,
      sql`CREATE TABLE IF NOT EXISTS hr_store_tasks(
 id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, scope text NOT NULL, request_key uuid NOT NULL,
 store_id int NOT NULL REFERENCES stores(id), person_id int REFERENCES hr_people(id),
 title text NOT NULL, kind text NOT NULL, steps text[] NOT NULL, photo_required boolean NOT NULL,
 starts date NOT NULL, ends date, repeat_days int NOT NULL CHECK(repeat_days IN (0,1,7)), due time NOT NULL,
 created_by int NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),
 stopped_by int REFERENCES users(id),stopped_at timestamptz, UNIQUE(scope,request_key))`,
      sql`CREATE TABLE IF NOT EXISTS hr_store_completions(
 id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,task int NOT NULL REFERENCES hr_store_tasks(id),
 day date NOT NULL,done_by int NOT NULL REFERENCES users(id),done_at timestamptz NOT NULL DEFAULT now(),
 note text NOT NULL,photo bytea,UNIQUE(task,day))`,
    ])
    .catch((e) => {
      ready = undefined;
      throw e;
    });
  await ready;
  return sql;
}

function managed(sql: Sql, actor: HrActor) {
  return sql`(${actor.isDirector} OR s.id=ANY(${actor.stores}::int[]))`;
}
function member(sql: Sql) {
  return sql`p.archived_at IS NULL AND (p.store_id=s.id OR s.id=ANY(p.secondary_store_ids))`;
}
function eligible(sql: Sql) {
  return sql`${member(sql)} AND u.isactive AND u.role<>'manager'
 AND (u.role='super_admin' OR 'hr'=ANY(regexp_split_to_array(lower(trim(u.portalaccess)), '[[:space:]]*,[[:space:]]*')))`;
}
function visible(sql: Sql, actor: HrActor) {
  return sql`t.scope=${scope} AND s.isactive AND (${managed(sql, actor)} OR EXISTS(
 SELECT 1 FROM hr_people p WHERE ${member(sql)} AND p.id=${actor.personId} AND p.user_id=${actor.id}
 AND (t.person_id IS NULL OR t.person_id=p.id)))`;
}
export async function createTask(actor: HrActor, data: FormData) {
  const field = (key: string) => textField(data, key);
  const store = formId(field('store')),
    person = formId(field('person'));
  const title = field('title'),
    kind = field('kind'),
    key = field('key');
  const steps = field('steps')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  const repeat = field('repeat'),
    starts = field('starts'),
    ends = repeat === '0' ? starts : field('ends') || null,
    due = field('due');
  if (
    !store ||
    (field('person') && !person) ||
    !title ||
    title.length > 120 ||
    !['Opening', 'Closing', 'Task'].includes(kind) ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(key) ||
    steps.length > 30 ||
    steps.some((s) => s.length > 240) ||
    (!steps.length && kind !== 'Task') ||
    !['0', '1', '7'].includes(repeat) ||
    !isDate(starts) ||
    starts < dublinDate() ||
    (ends && (!isDate(ends) || ends < starts)) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(due)
  )
    return false;
  const sql = await database();
  const rows =
    await sql`INSERT INTO hr_store_tasks(scope,request_key,store_id,person_id,title,kind,steps,photo_required,starts,ends,repeat_days,due,created_by)
 SELECT ${scope},${key},s.id,${person},${title},${kind},${steps}::text[],${data.has('photoRequired')},${starts},${ends},${repeat},${due},${actor.id}
 FROM stores s WHERE s.id=${store} AND s.isactive AND ${managed(sql, actor)}
 AND (${person}::int IS NULL OR EXISTS(SELECT 1 FROM hr_people p JOIN users u ON u.id=p.user_id WHERE p.id=${person} AND ${eligible(sql)}))
 ON CONFLICT DO NOTHING RETURNING id`;
  return !!rows.length;
}
export async function stopTask(actor: HrActor, id: number) {
  const sql = await database();
  const rows = await sql`UPDATE hr_store_tasks t SET stopped_at=now(),stopped_by=${actor.id} FROM stores s
 WHERE s.id=t.store_id AND ${managed(sql, actor)} AND t.scope=${scope} AND t.id=${id} AND t.stopped_at IS NULL RETURNING t.id`;
  return !!rows.length;
}

// Derive each Dublin business day without a scheduler. A one-off ends on its start date.
function pending(sql: Sql, actor: HrActor) {
  return sql`FROM hr_store_tasks t JOIN stores s ON s.id=t.store_id
 LEFT JOIN hr_people assignee ON assignee.id=t.person_id
 CROSS JOIN LATERAL generate_series(0,least(t.ends,(now() AT TIME ZONE 'Europe/Dublin')::date)-t.starts,greatest(1,t.repeat_days)) n(i)
 WHERE ${visible(sql, actor)} AND t.stopped_at IS NULL
 AND NOT EXISTS(SELECT 1 FROM hr_store_completions c WHERE c.task=t.id AND c.day=t.starts+n.i)`;
}
export async function taskCounts(actor: HrActor) {
  const sql = await database();
  const [row] = await sql`SELECT count(*)::int AS total,
 (count(*) FILTER(WHERE ((t.starts+n.i+t.due) AT TIME ZONE 'Europe/Dublin')<now()))::int AS late ${pending(sql, actor)}`;
  return row;
}
export async function taskReport(actor: HrActor, start: string, end: string) {
  const sql = await database();
  const [open, completed] = await sql.transaction([
    sql`SELECT s.id, count(*)::int AS outstanding,
      (count(*) FILTER(WHERE ((t.starts+n.i+t.due) AT TIME ZONE 'Europe/Dublin')<now()))::int AS overdue
      ${pending(sql, actor)} AND ${managed(sql, actor)} GROUP BY s.id`,
    sql`SELECT s.id, count(*)::int AS finished,
      (count(*) FILTER(WHERE c.done_at <= ((c.day+t.due) AT TIME ZONE 'Europe/Dublin')))::int AS on_time
      FROM hr_store_completions c JOIN hr_store_tasks t ON t.id=c.task JOIN stores s ON s.id=t.store_id
      WHERE t.scope=${scope} AND ${managed(sql, actor)} AND c.day BETWEEN ${start} AND ${end}
      GROUP BY s.id`,
  ]);
  return { open, completed };
}

export async function taskBoard(actor: HrActor) {
  const sql = await database();
  const [stores, people, schedules, open, history] = await sql.transaction([
    sql`SELECT s.id,s.name FROM stores s WHERE s.isactive AND ${managed(sql, actor)} ORDER BY s.name`,
    sql`SELECT s.id AS store,p.id,p.name FROM stores s CROSS JOIN hr_people p JOIN users u ON u.id=p.user_id
 WHERE s.isactive AND ${managed(sql, actor)} AND ${eligible(sql)} ORDER BY p.name`,
    sql`SELECT t.id,t.title,s.name AS store,p.name,t.starts::text,t.ends::text,t.repeat_days,to_char(t.due,'HH24:MI') AS due
 FROM hr_store_tasks t JOIN stores s ON s.id=t.store_id LEFT JOIN hr_people p ON p.id=t.person_id
 WHERE ${managed(sql, actor)} AND s.isactive AND t.scope=${scope} AND t.stopped_at IS NULL
 AND (t.ends IS NULL OR t.ends>=(now() AT TIME ZONE 'Europe/Dublin')::date OR
 EXISTS(SELECT 1 FROM generate_series(0,t.ends-t.starts,greatest(1,t.repeat_days)) n(i)
 WHERE NOT EXISTS(SELECT 1 FROM hr_store_completions c WHERE c.task=t.id AND c.day=t.starts+n.i)))
 ORDER BY s.name,t.starts,t.due`,
    sql`SELECT t.id,t.title,t.kind,t.steps,t.photo_required,s.name AS store,assignee.name,
 (t.starts+n.i)::text AS day,to_char(t.due,'HH24:MI') AS due,
 ((t.starts+n.i+t.due) AT TIME ZONE 'Europe/Dublin')<now() AS late,
 (t.person_id IS NULL OR t.person_id=${actor.personId}) AS mine
 ${pending(sql, actor)} ORDER BY t.starts+n.i,t.due,s.name,t.id`,
    sql`SELECT c.id,t.title,t.steps,s.name AS store,c.day::text,to_char(t.due,'HH24:MI') AS due,
 u.name,c.note,c.photo IS NOT NULL AS proof,to_char(c.done_at AT TIME ZONE 'Europe/Dublin','DD Mon YYYY HH24:MI') AS completed
 FROM hr_store_completions c JOIN hr_store_tasks t ON t.id=c.task JOIN stores s ON s.id=t.store_id
 JOIN users u ON u.id=c.done_by WHERE ${visible(sql, actor)} ORDER BY c.done_at DESC LIMIT 100`,
  ]);
  return { stores, people, schedules, open, history };
}
export async function finishTask(actor: HrActor, id: number, data: FormData) {
  const day = textField(data, 'day'),
    note = textField(data, 'note');
  const ticks = data.getAll('step');
  if (!isDate(day) || note.length > 500 || ticks.some((value, i) => value !== String(i))) return false;
  const file = data.get('photo');
  let proof: string | null = null;
  if (file && typeof file !== 'string' && file.size) {
    if (file.size > PHOTO_UPLOAD_BYTES) return false;
    try {
      const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: PHOTO_MAX_EDGE ** 2 });
      const info = await image.metadata();
      if (info.format !== 'jpeg' || Math.max(info.width, info.height) > PHOTO_MAX_EDGE) return false;
      proof = (await image.jpeg({ quality: 82 }).toBuffer()).toString('base64');
    } catch {
      return false;
    }
  }
  const sql = await database();
  const rows = await sql`INSERT INTO hr_store_completions(task,day,done_by,note,photo)
 SELECT t.id,${day},${actor.id},${note},decode(${proof},'base64')
 ${pending(sql, actor)} AND t.id=${id} AND t.starts+n.i=${day}::date
 AND (t.person_id IS NULL OR t.person_id=${actor.personId})
 AND cardinality(t.steps)=${ticks.length} AND (NOT t.photo_required OR ${!!proof})
 FOR UPDATE OF t ON CONFLICT DO NOTHING RETURNING id`;
  return !!rows.length;
}
export async function taskPhoto(actor: HrActor, id: number) {
  const sql = await database();
  const [row] = await sql`SELECT encode(c.photo,'base64') AS image FROM hr_store_completions c
 JOIN hr_store_tasks t ON t.id=c.task JOIN stores s ON s.id=t.store_id WHERE c.id=${id} AND ${visible(sql, actor)}`;
  return row?.image ? Buffer.from(row.image, 'base64') : null;
}
