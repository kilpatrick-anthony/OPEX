import 'server-only';

import { hrDatabase } from '@/lib/hrDb';
import type { HrActor } from '@/lib/hrAccess';

let ready: Promise<unknown> | undefined;
export async function workflowsDatabase() {
  const sql = await hrDatabase();
  ready ??= sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431905)`,
    sql`CREATE TABLE IF NOT EXISTS hr_compliance_followups (
      person_id integer NOT NULL REFERENCES hr_people(id),
      item_key text NOT NULL,
      owner_id integer REFERENCES users(id),
      due date NOT NULL,
      PRIMARY KEY (person_id, item_key)
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_leaver_plans (
      person_id integer PRIMARY KEY REFERENCES hr_people(id),
      last_day date NOT NULL,
      completed_at timestamptz,
      cancelled_at timestamptz
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_leaver_steps (
      person_id integer NOT NULL REFERENCES hr_leaver_plans(person_id),
      step text NOT NULL CHECK (step IN ('handover','payroll','access','records')),
      completed_by integer NOT NULL REFERENCES users(id),
      completed_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (person_id, step)
    )`,
  ]).catch((error) => { ready = undefined; throw error; });
  await ready;
  return sql;
}

export async function listComplianceOwners(sql: Awaited<ReturnType<typeof workflowsDatabase>>, actor: HrActor) {
  return await sql`SELECT u.id, u.name, u.role,
    ARRAY(SELECT l.store_id FROM hr_store_leads l JOIN stores s ON s.id=l.store_id AND s.isactive
      WHERE l.user_id=u.id AND (${actor.isDirector} OR l.store_id=ANY(${actor.stores}::integer[]))) AS stores
    FROM users u WHERE u.isactive AND (
      u.role IN ('director','super_admin') OR (u.role <> 'manager' AND EXISTS (
        SELECT 1 FROM hr_store_leads l JOIN stores s ON s.id=l.store_id AND s.isactive
        JOIN hr_people p ON p.user_id=u.id AND p.archived_at IS NULL
        WHERE l.user_id=u.id AND (${actor.isDirector} OR l.store_id=ANY(${actor.stores}::integer[]))
        AND 'hr'=ANY(regexp_split_to_array(lower(trim(u.portalaccess)), '[[:space:]]*,[[:space:]]*'))
      ))
    ) AND (u.role <> 'director' OR 'hr'=ANY(regexp_split_to_array(lower(trim(u.portalaccess)), '[[:space:]]*,[[:space:]]*')))
    ORDER BY u.name` as { id: number; name: string; role: string; stores: number[] }[];
}

export function canOwnComplianceItem(owner: { role: string; stores: number[] }, store: number | null) {
  return owner.role === 'director' || owner.role === 'super_admin' || (store !== null && owner.stores.includes(store));
}
