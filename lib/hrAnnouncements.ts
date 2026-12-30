import 'server-only';
import { scope } from '@/lib/companyServer';
import { hrDatabase } from '@/lib/hrDb';
import type { HrActor } from '@/lib/hrAccess';
import { formId, isDate } from '@/lib/peopleDevelopmentDb';

let ready: Promise<unknown> | undefined;
async function database() {
  const sql = await hrDatabase();
  ready ??= sql
    .transaction([
      sql`SELECT pg_advisory_xact_lock(56431974)`,
      sql`CREATE TABLE IF NOT EXISTS hr_announcements(
 id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,scope text NOT NULL,request_key uuid NOT NULL,
 store_id int REFERENCES stores(id),title text NOT NULL,body text NOT NULL,required boolean NOT NULL,
 author int NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),
 publish_at timestamptz NOT NULL,withdrawn_at timestamptz,withdrawn_by int REFERENCES users(id),
 UNIQUE(scope,author,request_key))`,
      sql`CREATE TABLE IF NOT EXISTS hr_announcement_recipients(
 announcement int REFERENCES hr_announcements(id),person_id int REFERENCES hr_people(id),
 user_id int NOT NULL REFERENCES users(id),confirmed_at timestamptz,
 PRIMARY KEY(announcement,person_id))`,
      sql`CREATE INDEX IF NOT EXISTS hr_announcements_person ON hr_announcement_recipients(person_id,announcement)`,
    ])
    .catch((error) => {
      ready = undefined;
      throw error;
    });
  await ready;
  return sql;
}

type Sql = Awaited<ReturnType<typeof hrDatabase>>;
function active(sql: Sql) {
  return sql`p.archived_at IS NULL AND u.isactive AND u.role<>'manager'
 AND (u.role='super_admin' OR 'hr'=ANY(regexp_split_to_array(lower(trim(u.portalaccess)), '[[:space:]]*,[[:space:]]*')))`;
}
function recipient(sql: Sql, actor: HrActor) {
  return sql`a.scope=${scope} AND a.withdrawn_at IS NULL AND a.publish_at<=now()
 AND r.person_id=${actor.personId} AND r.user_id=${actor.id} AND p.user_id=r.user_id AND ${active(sql)}
 AND (a.store_id IS NULL OR a.store_id=p.store_id)`;
}
function manager(sql: Sql, actor: HrActor) {
  return sql`a.scope=${scope} AND (${actor.isDirector} OR a.store_id=ANY(${actor.stores}::int[]))`;
}

export async function publish(actor: HrActor, data: FormData) {
  const get = (key: string) => String(data.get(key) ?? '').trim();
  const store = formId(get('store')),
    key = get('key'),
    title = get('title'),
    body = get('body'),
    date = get('publish');
  if (
    !store ? get('store') !== 'all' || !actor.isDirector : !actor.isDirector && !actor.stores.includes(store)
  )
    return 'invalid';
  if (
    !title ||
    title.length > 120 ||
    !body ||
    body.length > 5000 ||
    !data.has('confirm') ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key)
  )
    return 'invalid';
  if (date && (!/^20\d\d-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(date) || !isDate(date.slice(0, 10))))
    return 'time';
  const sql = await database();
  // Resolve local time in Postgres and reject skipped or repeated clock-change minutes.
  const [result] = await sql`WITH timing AS (SELECT ${date || null}::timestamp AS local_time),
 release AS (SELECT local_time,coalesce(local_time AT TIME ZONE 'Europe/Dublin',now()) AS instant FROM timing),
 valid AS (SELECT instant FROM release WHERE local_time IS NULL OR (instant>now()
 AND instant AT TIME ZONE 'Europe/Dublin'=local_time
 AND (instant-interval '1 hour') AT TIME ZONE 'Europe/Dublin'<>local_time
 AND (instant+interval '1 hour') AT TIME ZONE 'Europe/Dublin'<>local_time)),
 audience AS (SELECT p.id,p.user_id FROM hr_people p JOIN users u ON u.id=p.user_id
 WHERE ${active(sql)} AND (p.start_date IS NULL OR p.start_date<=(now() AT TIME ZONE 'Europe/Dublin')::date)
 AND (${store}::int IS NULL OR (p.store_id=${store} AND EXISTS(SELECT 1 FROM stores WHERE id=p.store_id AND isactive)))),
 created AS (INSERT INTO hr_announcements(scope,request_key,store_id,title,body,required,author,publish_at)
 SELECT ${scope},${key}::uuid,${store}::int,${title},${body},${data.has('required')},${actor.id},instant
 FROM valid WHERE EXISTS(SELECT 1 FROM audience) ON CONFLICT DO NOTHING RETURNING id),
 delivered AS (INSERT INTO hr_announcement_recipients(announcement,person_id,user_id)
 SELECT created.id,audience.id,audience.user_id FROM created CROSS JOIN audience)
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM valid) THEN 'time'
 WHEN NOT EXISTS(SELECT 1 FROM audience) THEN 'empty'
 WHEN NOT EXISTS(SELECT 1 FROM created) THEN 'duplicate' ELSE 'saved' END AS status`;
  return String(result.status);
}

export async function personalNotices(actor: HrActor, pendingOnly = false) {
  if (!actor.personId) return [];
  const sql = await database();
  return sql`SELECT a.id,a.title,a.publish_at,a.required,r.confirmed_at,
 CASE WHEN NOT ${pendingOnly} THEN a.body END AS body,author.name AS sender,s.name AS store
 FROM hr_announcements a JOIN hr_announcement_recipients r ON r.announcement=a.id
 JOIN hr_people p ON p.id=r.person_id JOIN users u ON u.id=p.user_id
 JOIN users author ON author.id=a.author LEFT JOIN stores s ON s.id=a.store_id
 WHERE ${recipient(sql, actor)} AND (NOT ${pendingOnly} OR r.confirmed_at IS NULL)
 ORDER BY r.confirmed_at IS NULL DESC,a.required AND r.confirmed_at IS NULL DESC,a.publish_at DESC,a.id DESC`;
}
export async function confirmNotice(actor: HrActor, id: number, ack: boolean) {
  if (!actor.personId) return false;
  const sql = await database();
  const rows = await sql`UPDATE hr_announcement_recipients r SET confirmed_at=now()
 FROM hr_announcements a,hr_people p,users u
 WHERE a.id=${id} AND a.id=r.announcement AND p.id=r.person_id AND u.id=p.user_id
 AND ${recipient(sql, actor)} AND (NOT a.required OR ${ack}) AND r.confirmed_at IS NULL RETURNING r.person_id`;
  return rows.length === 1;
}
export async function withdraw(actor: HrActor, id: number) {
  const sql = await database();
  const rows = await sql`UPDATE hr_announcements a SET withdrawn_at=now(),withdrawn_by=${actor.id}
 WHERE ${manager(sql, actor)} AND a.id=${id} AND a.withdrawn_at IS NULL
 AND (${actor.isDirector} OR a.author=${actor.id}) RETURNING id`;
  return rows.length === 1;
}
export async function management(actor: HrActor) {
  if (!actor.isDirector && !actor.stores.length) return { stores: [], notices: [] };
  const sql = await database();
  const [stores, notices] = await sql.transaction([
    sql`SELECT id,name FROM stores WHERE isactive AND (${actor.isDirector} OR id=ANY(${actor.stores}::int[])) ORDER BY name`,
    sql`SELECT a.id,a.title,a.body,a.publish_at,a.required,a.author,a.withdrawn_at,
 a.publish_at>now() AS scheduled,author.name AS sender,s.name AS store,
 jsonb_agg(jsonb_build_object('name',p.name,'person',p.id,'at',r.confirmed_at,
 'active',coalesce((${active(sql)} AND p.user_id=r.user_id AND (a.store_id IS NULL OR p.store_id=a.store_id)),false))
 ORDER BY p.name,p.id) AS recipients
 FROM hr_announcements a JOIN users author ON author.id=a.author LEFT JOIN stores s ON s.id=a.store_id
 JOIN hr_announcement_recipients r ON r.announcement=a.id JOIN hr_people p ON p.id=r.person_id
 JOIN users u ON u.id=r.user_id
 WHERE ${manager(sql, actor)} AND (${actor.isDirector} OR p.store_id=a.store_id)
 GROUP BY a.id,author.name,s.name ORDER BY a.withdrawn_at IS NULL DESC,a.publish_at DESC,a.id DESC`,
  ]);
  return { stores, notices };
}
