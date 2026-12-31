import 'server-only';
import { randomUUID } from 'node:crypto';
import { cache } from 'react';
import { workspaceSql, scope } from './workspaceDb';
import { standardSkills } from './peopleDevelopment';
import { onboardingTasks, onboardingLessons } from './onboardingLessons';
import { parseShiftPlan, versionLessons, type SavedLesson } from './shiftPlan';

const legacy: SavedLesson[] = standardSkills.map((s, i) => {
  const lesson = onboardingLessons[s.key];
  return {
    title: s.title,
    task: onboardingTasks(i === 5 ? 'lead' : 'team')[Math.min(i, 4)].title,
    local: s.local,
    text: lesson.text,
    question: lesson.question,
    options: [...lesson.options],
    answer: lesson.answer,
    key: s.key,
  };
});
let ready: Promise<unknown> | undefined;
async function database() {
  const sql = await workspaceSql();
  ready ??= sql
    .transaction([
      sql`SELECT pg_advisory_xact_lock(56431989)`,
      sql`CREATE TABLE IF NOT EXISTS portal_shift_plans(scope text NOT NULL, revision integer NOT NULL,
 lessons jsonb NOT NULL, changed_by integer NOT NULL, changed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(scope,revision))`,
    ])
    .catch((e) => {
      ready = undefined;
      throw e;
    });
  await ready;
  return sql;
}
export const readShiftPlan = cache(async () => {
  const sql = await database();
  const [row] =
    await sql`SELECT revision,lessons FROM portal_shift_plans WHERE scope=${scope} ORDER BY revision DESC LIMIT 1`;
  return { revision: Number(row?.revision ?? 0), lessons: (row?.lessons ?? legacy) as SavedLesson[] };
});
export async function publishShiftPlan(actor: number, revision: number, input: unknown) {
  const plan = parseShiftPlan(input);
  if (!plan) return 'lessonsInvalid';
  const current = await readShiftPlan();
  if (current.revision !== revision) return 'stale';
  const lessons = versionLessons(plan, current.lessons, () => randomUUID());
  const sql = await database();
  const rows = await sql`INSERT INTO portal_shift_plans(scope,revision,lessons,changed_by)
 VALUES(${scope},${revision + 1},${JSON.stringify(lessons)}::jsonb,${actor}) ON CONFLICT DO NOTHING RETURNING revision`;
  return rows.length ? 'saved' : 'stale';
}
export async function lessonArchive(keys: string[]) {
  const map = new Map(legacy.map((l) => [l.key, l]));
  const missing = [...new Set(keys.filter((k) => k && !map.has(k)))];
  if (missing.length) {
    const sql = await database();
    const rows = await sql`SELECT DISTINCT item FROM portal_shift_plans p
 CROSS JOIN LATERAL jsonb_array_elements(p.lessons) AS l(item)
 WHERE p.scope=${scope} AND item->>'key'=ANY(${missing}::text[])`;
    for (const { item } of rows) map.set(item.key, item);
  }
  return map;
}
export const foodLessons = legacy;
