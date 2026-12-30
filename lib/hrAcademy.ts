import 'server-only';
import { scope, getCompany } from '@/lib/companyServer';
import { hrDatabase } from '@/lib/hrDb';
import type { HrActor } from '@/lib/hrAccess';
import { formId, textField, isDate, type DevelopmentActor } from '@/lib/peopleDevelopmentDb';
import { resources, referenceMaterials } from '@/lib/hrKnowledge';
import { dublinDate } from '@/lib/hrTypes';

export type Question = { prompt: string; options: string[] };
let ready: Promise<unknown> | undefined;
async function database() {
  const sql = await hrDatabase();
  ready ??= sql
    .transaction([
      sql`SELECT pg_advisory_xact_lock(56431976)`,
      sql`CREATE TABLE IF NOT EXISTS hr_courses(
 id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,scope text NOT NULL,store_id int REFERENCES stores(id),
 title text NOT NULL,lesson text NOT NULL,url text,source text NOT NULL,questions jsonb NOT NULL,
 answers jsonb NOT NULL,months int NOT NULL,created_by int REFERENCES users(id),created_at timestamptz DEFAULT now(),
 archived_at timestamptz)`,
      sql`CREATE UNIQUE INDEX IF NOT EXISTS hr_live_course ON hr_courses(scope,source) WHERE archived_at IS NULL`,
      sql`CREATE TABLE IF NOT EXISTS hr_course_assignments(
 id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,course int NOT NULL REFERENCES hr_courses(id),
 person_id int NOT NULL REFERENCES hr_people(id),due date NOT NULL,assigned_by int REFERENCES users(id),
 assigned_at timestamptz DEFAULT now(),cancelled_at timestamptz,version int NOT NULL DEFAULT 1,
 expires date,completed date,last_score int)`,
      sql`CREATE UNIQUE INDEX IF NOT EXISTS hr_course_active ON hr_course_assignments(course,person_id) WHERE cancelled_at IS NULL`,
      sql`CREATE TABLE IF NOT EXISTS hr_course_attempts(
 id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,assignment int REFERENCES hr_course_assignments(id),
 taken_at timestamptz NOT NULL DEFAULT now(),score int NOT NULL,passed boolean NOT NULL,
 learner text NOT NULL,issuer text NOT NULL,completed date,expires date)`,
      sql`CREATE INDEX IF NOT EXISTS hr_course_history ON hr_course_attempts(assignment)`,
    ])
    .catch((e) => {
      ready = undefined;
      throw e;
    });
  await ready;
  return sql;
}
type Sql = Awaited<ReturnType<typeof database>>;
function manages(sql: Sql, actor: HrActor) {
  return sql`(${actor.isDirector} OR (p.store_id=ANY(${actor.stores}::int[]) AND p.user_id IS DISTINCT FROM ${actor.id}))`;
}
function active(sql: Sql) {
  return sql`p.archived_at IS NULL AND u.isactive AND u.role<>'manager'
 AND (u.role='super_admin' OR 'hr'=ANY(regexp_split_to_array(lower(trim(u.portalaccess)), '[[:space:]]*,[[:space:]]*')))`;
}
function available(sql: Sql) {
  return sql`a.cancelled_at IS NULL AND c.archived_at IS NULL AND (c.store_id IS NULL OR c.store_id=p.store_id)`;
}
export async function sources(ctx: DevelopmentActor) {
  if (!ctx.hr?.isDirector) return [];
  const { articles } = await resources(ctx);
  return [...articles, ...referenceMaterials(ctx, (s) => s)]
    .filter((r) => r.kind === 'Training')
    .map((r) => ({ ...r, key: r.id + ':' + r.revision }));
}

export async function createCourse(ctx: DevelopmentActor, data: FormData) {
  if (!ctx.hr?.isDirector) return false;
  const get = (k: string) => textField(data, k);
  const source = (await sources(ctx)).find((s) => s.key === get('source'));
  if (!source || !['0', '3', '6', '12', '24', '36'].includes(get('months'))) return false;
  const questions: Question[] = [],
    answers: number[] = [];
  for (let i = 0; i < 5; i++) {
    const prompt = get('prompt' + i),
      options = [0, 1, 2].map((j) => get('choice' + i + '-' + j)),
      answer = get('answer' + i);
    if (!prompt && !options.some(Boolean) && !answer) continue;
    if (
      !prompt ||
      prompt.length > 400 ||
      options.some((o) => !o || o.length > 200) ||
      new Set(options.map((o) => o.toLowerCase())).size !== 3 ||
      !/^[123]$/.test(answer)
    )
      return false;
    questions.push({ prompt, options });
    answers.push(Number(answer));
  }
  if (!questions.length) return false;
  const sql = await database();
  const rows =
    await sql`INSERT INTO hr_courses(scope,store_id,title,lesson,url,source,questions,answers,months,created_by)
 VALUES(${scope},${source.store_id},${source.title},${source.body},${source.url},${source.key},
 ${JSON.stringify(questions)}::jsonb,${JSON.stringify(answers)}::jsonb,${Number(get('months'))},${ctx.hr.id})
 ON CONFLICT DO NOTHING RETURNING id`;
  return rows.length === 1;
}

export async function assign(actor: HrActor, data: FormData) {
  const course = formId(textField(data, 'course')),
    due = textField(data, 'due');
  const people = data.getAll('person').map((v) => formId(String(v)));
  if (!course || !people.length || people.includes(null) || !isDate(due) || due < dublinDate()) return 0;
  const sql = await database();
  const rows = await sql`INSERT INTO hr_course_assignments(course,person_id,due,assigned_by)
 SELECT c.id,p.id,${due}::date,${actor.id} FROM hr_courses c CROSS JOIN hr_people p JOIN users u ON u.id=p.user_id
 WHERE c.id=${course} AND c.scope=${scope} AND c.archived_at IS NULL
 AND (c.store_id IS NULL OR c.store_id=p.store_id) AND p.id=ANY(${people}::int[])
 AND ${active(sql)} AND ${manages(sql, actor)} ORDER BY p.id ON CONFLICT DO NOTHING RETURNING id`;
  return rows.length;
}

export async function stopTraining(actor: HrActor, id: number, archive: boolean) {
  const sql = await database();
  const rows = archive
    ? await sql`UPDATE hr_courses SET archived_at=now() WHERE id=${id} AND scope=${scope}
 AND ${actor.isDirector} AND archived_at IS NULL RETURNING id`
    : await sql`UPDATE hr_course_assignments a SET cancelled_at=now() FROM hr_courses c,hr_people p
 WHERE a.id=${id} AND a.course=c.id AND c.scope=${scope} AND a.person_id=p.id
 AND ${available(sql)} AND ${manages(sql, actor)} RETURNING a.id`;
  return rows.length === 1;
}

// The version changes on every attempt. A retry of the same form cannot issue a second certificate.
export async function grade(actor: HrActor, data: FormData) {
  const id = formId(textField(data, 'id')),
    version = formId(textField(data, 'version'));
  if (!actor.personId || !id || !version) return null;
  const sql = await database();
  const [row] = await sql`SELECT c.answers FROM hr_course_assignments a JOIN hr_courses c ON c.id=a.course
 JOIN hr_people p ON p.id=a.person_id WHERE c.scope=${scope} AND a.id=${id} AND a.version=${version}
 AND p.id=${actor.personId} AND p.user_id=${actor.id} AND ${available(sql)}`;
  if (!row) return null;
  const key: number[] = row.answers;
  const answers = key.map((_, i) => formId(textField(data, 'q' + i)));
  if (answers.some((n) => !n || n > 3)) return null;
  const score = key.filter((value, i) => value === answers[i]).length,
    passed = score === key.length;
  const { company } = await getCompany();
  const rows = await sql`WITH graded AS (
 UPDATE hr_course_assignments a SET version=version+1,last_score=${score},
 completed=CASE WHEN ${passed} THEN (now() AT TIME ZONE 'Europe/Dublin')::date ELSE a.completed END,
 expires=CASE WHEN NOT ${passed} THEN a.expires WHEN c.months>0 THEN
 ((now() AT TIME ZONE 'Europe/Dublin')::date+make_interval(months=>c.months))::date END
 FROM hr_courses c,hr_people p,users u WHERE a.id=${id} AND a.version=${version} AND a.course=c.id
 AND c.scope=${scope} AND a.person_id=p.id AND p.id=${actor.personId} AND p.user_id=u.id AND u.id=${actor.id}
 AND ${active(sql)} AND ${available(sql)} AND (a.completed IS NULL OR a.expires<=(now() AT TIME ZONE 'Europe/Dublin')::date+30)
 RETURNING a.id,a.completed,a.expires,p.name)
 INSERT INTO hr_course_attempts(assignment,score,passed,learner,issuer,completed,expires)
 SELECT id,${score},${passed},name,${company.name},CASE WHEN ${passed} THEN completed END,
 CASE WHEN ${passed} THEN expires END FROM graded RETURNING id`;
  return rows.length ? { passed, score, total: key.length } : null;
}

export async function assignments(actor: HrActor, alerts = false) {
  const sql = await database();
  return sql`SELECT a.id,a.course,c.title,p.name,p.id AS person,c.store_id,a.due::text,a.completed::text,a.expires::text,
 a.version,a.last_score,p.id IS NOT DISTINCT FROM ${actor.personId} AS own,
 a.completed IS NULL OR coalesce(a.expires<=${dublinDate()}::date+30,false) AS pending,
 CASE WHEN ${!alerts} AND p.id=${actor.personId} THEN c.lesson END AS lesson,
 CASE WHEN ${!alerts} AND p.id=${actor.personId} THEN c.questions END AS questions,c.url,
 coalesce(a.expires,a.due)::text AS deadline
 FROM hr_course_assignments a JOIN hr_courses c ON c.id=a.course JOIN hr_people p ON p.id=a.person_id
 JOIN users u ON u.id=p.user_id WHERE c.scope=${scope} AND ${active(sql)} AND ${available(sql)}
 AND (p.id=${actor.personId} OR ${manages(sql, actor)})
 AND (${!alerts} OR a.completed IS NULL OR a.expires<=${dublinDate()}::date+30)
 ORDER BY coalesce(a.expires,a.due),p.name,a.id`;
}
export async function catalogue(actor: HrActor) {
  if (!actor.isDirector && !actor.stores.length) return { people: [], courses: [] };
  const sql = await database();
  const [people, courses] = await Promise.all([
    sql`SELECT p.id,p.name,p.store_id,s.name AS store FROM hr_people p JOIN users u ON u.id=p.user_id
 LEFT JOIN stores s ON s.id=p.store_id WHERE ${active(sql)} AND ${manages(sql, actor)} ORDER BY p.name`,
    sql`SELECT c.id,c.title,c.months,c.store_id,c.source,s.name AS store FROM hr_courses c LEFT JOIN stores s ON c.store_id=s.id
 WHERE c.scope=${scope} AND c.archived_at IS NULL AND (${actor.isDirector} OR c.store_id IS NULL
 OR c.store_id=ANY(${actor.stores}::int[])) ORDER BY c.title,c.id DESC`,
  ]);
  return { people, courses };
}
export async function certificates(actor: HrActor, id: number | null = null) {
  const sql = await database();
  return sql`SELECT t.id,t.learner,t.issuer,c.title,t.completed::text,t.expires::text,t.score,a.person_id
 FROM hr_course_attempts t JOIN hr_course_assignments a ON a.id=t.assignment JOIN hr_courses c ON c.id=a.course
 JOIN hr_people p ON p.id=a.person_id WHERE t.passed AND c.scope=${scope} AND (${id}::int IS NULL OR t.id=${id})
 AND ((p.id=${actor.personId} AND p.user_id=${actor.id}) OR ${actor.isDirector} OR (p.archived_at IS NULL AND (c.store_id IS NULL OR c.store_id=p.store_id) AND ${manages(sql, actor)})) ORDER BY t.id DESC`;
}
