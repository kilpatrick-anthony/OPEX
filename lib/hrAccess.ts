import 'server-only';

import { getModules } from '@/lib/companyServer';
import { cache } from 'react';

import { getInternalUser } from '@/lib/internalUser';
import { hrDatabase, type HrPerson, type HrRecord } from '@/lib/hrDb';
import { userCanAccessPortal } from '@/lib/portalAccess';

export const getHrActor = cache(async () => {
  const user = await getInternalUser();
  if (!user || user.role === 'manager' || (user.role !== 'super_admin' && !userCanAccessPortal(user.portalAccess, 'hr'))) return null;
  if (!(await getModules()).enabled.includes('hr')) return null;
  const sql = await hrDatabase();
  const [identity] = await sql`SELECT id FROM hr_people WHERE user_id = ${user.id} AND archived_at IS NULL`;
  const leadStores = identity ? await sql`
    SELECT l.store_id FROM hr_store_leads l JOIN stores s ON s.id = l.store_id AND s.isactive
    WHERE l.user_id = ${user.id}
  ` : [];
  return {
    id: user.id,
    name: user.name,
    personId: identity ? Number(identity.id) : null,
    isAdmin: user.role === 'super_admin',
    isDirector: user.role === 'director' || user.role === 'super_admin',
    stores: leadStores.map((row) => Number(row.store_id)),
  };
});

export type HrActor = NonNullable<Awaited<ReturnType<typeof getHrActor>>>;

export function manages(actor: HrActor, person: HrPerson) {
  return actor.isDirector || (person.user_id !== actor.id && person.store_id !== null && actor.stores.includes(person.store_id));
}

export async function listHrPeople(actor: HrActor, includeArchived = false) {
  const sql = await hrDatabase();
  return await sql`
    SELECT p.*, p.start_date::text, s.name AS store,
      ARRAY(SELECT extra.name FROM stores extra WHERE extra.id = ANY(p.secondary_store_ids) ORDER BY extra.name) AS secondary_stores
    FROM hr_people p LEFT JOIN stores s ON s.id = p.store_id
    WHERE (p.archived_at IS NULL OR (${actor.isDirector} AND ${includeArchived}))
      AND (${actor.isDirector} OR p.user_id = ${actor.id} OR p.store_id = ANY(${actor.stores}::integer[]))
    ORDER BY p.name, p.id
  ` as HrPerson[];
}

export async function getHrPerson(actor: HrActor, id: number) {
  const sql = await hrDatabase();
  const [person] = await sql`
    SELECT p.*, p.start_date::text, s.name AS store,
      ARRAY(SELECT extra.name FROM stores extra WHERE extra.id = ANY(p.secondary_store_ids) ORDER BY extra.name) AS secondary_stores
    FROM hr_people p LEFT JOIN stores s ON s.id = p.store_id
    WHERE p.id = ${id} AND (
      ${actor.isDirector} OR (p.archived_at IS NULL AND (p.user_id = ${actor.id} OR p.store_id = ANY(${actor.stores}::integer[])))
    )
  ` as HrPerson[];
  return person;
}

export async function listHrRecords(actor: HrActor, people: HrPerson[]) {
  const sql = await hrDatabase();
  const managed = people.filter((person) => manages(actor, person)).map((person) => person.id);
  const own = people.filter((person) => person.user_id === actor.id).map((person) => person.id);
  return await sql`
    SELECT r.id, r.person_id, r.kind, r.title, r.status, r.due_date::text,
      CASE WHEN r.kind = 'permit' AND NOT (${actor.isDirector} OR r.person_id = ANY(${own}::integer[]))
        THEN '' ELSE r.notes END AS notes, r.score, r.employee_owner, r.employee_visible,
      r.acknowledged_at, r.version,
      EXISTS(SELECT 1 FROM hr_files f WHERE f.record_id = r.id
        AND (${actor.isDirector} OR (r.person_id = ANY(${own}::integer[]) AND f.employee_visible AND r.employee_visible))) AS has_file
    FROM hr_records r
    WHERE (r.person_id = ANY(${managed}::integer[]) AND (${actor.isDirector} OR r.kind <> 'document'))
      OR (r.person_id = ANY(${own}::integer[]) AND r.employee_visible AND r.status <> 'draft')
    ORDER BY r.due_date NULLS LAST, r.id DESC
  ` as HrRecord[];
}
