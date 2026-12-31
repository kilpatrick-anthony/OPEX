import 'server-only';
import { scope } from '@/lib/companyServer';
import { developmentDatabase, formId, textField, type DevelopmentActor } from '@/lib/peopleDevelopmentDb';
import { standardSkills } from '@/lib/peopleDevelopment';
import { onboardingLessons } from '@/lib/onboardingLessons';
import { accessibleHelp } from '@/lib/hrHelp';

export const kinds = ['Policy', 'Procedure', 'Training', 'FAQ'] as const;
export type Resource = {
  id: string;
  title: string;
  body: string;
  category: string;
  kind: string;
  store: string | null;
  store_id: number | null;
  revision: number;
  url: string | null;
  published_at: string;
};
let ready: Promise<unknown> | undefined;
async function database() {
  const sql = await developmentDatabase();
  ready ??= sql
    .transaction([
      sql`SELECT pg_advisory_xact_lock(56431975)`,
      sql`CREATE TABLE IF NOT EXISTS hr_knowledge_versions(
 scope text,article text,revision integer,kind text NOT NULL,title text NOT NULL,
 category text NOT NULL,body text NOT NULL,url text,store_id integer REFERENCES stores(id),
 author integer NOT NULL REFERENCES users(id),published_at timestamptz NOT NULL DEFAULT now(),
 archived boolean NOT NULL DEFAULT false,PRIMARY KEY(scope,article,revision))`,
    ])
    .catch((e) => {
      ready = undefined;
      throw e;
    });
  await ready;
  return sql;
}

// Numeric IDs preserve existing handbook links. New resources use UUIDs.
// Select the latest revision before checking location so earlier versions cannot reappear.
function current(sql: Awaited<ReturnType<typeof database>>) {
  return sql`SELECT DISTINCT ON (id) * FROM (
 SELECT article AS id,revision,kind,title,category,body,url,store_id,published_at,archived
 FROM hr_knowledge_versions WHERE scope=${scope}
 UNION ALL
 SELECT id::text,revision,'Procedure',title,category,body,NULL::text,store_id,published_at,archived
 FROM hr_handbook_articles WHERE NOT archived
 ) versions ORDER BY id,revision DESC`;
}

export async function resources(ctx: DevelopmentActor) {
  const sql = await database();
  const [articles, stores] = await Promise.all([
    sql`SELECT a.*,s.name AS store FROM (${current(sql)}) a LEFT JOIN stores s ON s.id=a.store_id
 WHERE NOT a.archived AND (${ctx.editor} OR a.store_id IS NULL OR a.store_id=ANY(${ctx.locations}::int[]))
 ORDER BY a.published_at DESC,a.id`,
    ctx.editor ? sql`SELECT id,name FROM stores WHERE isactive ORDER BY name` : [],
  ]);
  return { articles: articles as Resource[], stores };
}

function validLink(value: string) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return value.length <= 2048 && url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

export async function saveResource(ctx: DevelopmentActor, data: FormData, archive = false) {
  if (!ctx.editor) return false;
  const get = (k: string) => textField(data, k);
  const id = get('article'),
    revision = formId(get('revision'));
  const sql = await database();
  if (archive) {
    if (!id || !revision) return false;
    const rows =
      await sql`INSERT INTO hr_knowledge_versions(scope,article,revision,kind,title,category,body,url,store_id,author,archived)
 SELECT ${scope},id,revision+1,kind,title,category,body,url,store_id,${ctx.user.id},true
 FROM (${current(sql)}) a WHERE id=${id} AND revision=${revision} AND NOT archived
 ON CONFLICT DO NOTHING RETURNING article`;
    return rows.length === 1;
  }
  const title = get('title'),
    category = get('category'),
    body = get('body'),
    kind = get('kind'),
    url = get('url');
  const store = formId(get('store'));
  if (
    !title ||
    title.length > 120 ||
    !category ||
    category.length > 80 ||
    !body ||
    body.length > 18000 ||
    !kinds.some((k) => k === kind) ||
    !validLink(url) ||
    (!store && get('store') !== 'all')
  )
    return false;
  const key = get('key');
  if (!id && !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key))
    return false;
  if (id && !revision) return false;
  const rows =
    await sql`INSERT INTO hr_knowledge_versions(scope,article,revision,kind,title,category,body,url,store_id,author)
 SELECT ${scope},${id || key},${id ? Number(revision) + 1 : 1},${kind},${title},${category},${body},${url || null},${store}::int,${ctx.user.id}
 WHERE (${store}::int IS NULL OR EXISTS(SELECT 1 FROM stores WHERE id=${store} AND isactive))
 AND (${!id} OR EXISTS(SELECT 1 FROM (${current(sql)}) a WHERE id=${id} AND revision=${revision} AND NOT archived))
 ON CONFLICT DO NOTHING RETURNING article`;
  return rows.length === 1;
}

export function referenceMaterials(ctx: DevelopmentActor, t: (s: string) => string): Resource[] {
  const common = { store: null, store_id: null, revision: 0, published_at: '' };
  const lessons = standardSkills.map((skill) => ({
    ...common,
    id: 'lesson-' + skill.key,
    title: t(skill.title),
    kind: 'Training',
    category: 'Onboarding',
    body: t(onboardingLessons[skill.key].text),
    url: '/staff/my-week',
  }));
  const help = accessibleHelp(ctx.user.role, ctx.hr).map(({ title, steps, destination }, index) => ({
    ...common,
    id: 'help-' + index,
    title,
    kind: 'Portal help',
    category: t(destination.label),
    body: steps.map((step, i) => `${i + 1}. ${step}`).join('\n'),
    url: destination.href,
  }));
  return [...lessons, ...help];
}

function normalise(text: string) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}
export function searchResources(resources: Resource[], query: string, kind: string) {
  const terms = normalise(query).split(/\s+/).filter(Boolean);
  return resources.filter((r) => {
    if (kind && kind !== r.kind) return false;
    const haystack = normalise([r.title, r.body, r.kind, r.category, r.store ?? 'All stores'].join(' '));
    return terms.every((term) => haystack.includes(term));
  });
}
