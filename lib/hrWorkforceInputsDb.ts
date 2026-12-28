import 'server-only';

import { hrDatabase } from '@/lib/hrDb';
import { workflowsDatabase } from '@/lib/hrWorkflowsDb';
import type { WorkforceInput } from './hrWorkforceInputs';

let ready: Promise<unknown> | undefined;
export async function workforceInputsDatabase() {
  const sql = await hrDatabase();
  ready ??= sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431921)`,
    sql`CREATE TABLE IF NOT EXISTS hr_workforce_inputs (
      person_id integer NOT NULL REFERENCES hr_people(id),
      week_start date NOT NULL CHECK (extract(isodow FROM week_start)=1),
      roster_hours numeric(6,2) CHECK (roster_hours BETWEEN 0 AND 168),
      holiday_accrued numeric(8,2) CHECK (holiday_accrued >= 0),
      holiday_remaining numeric(8,2),
      roster_source text,
      holiday_source text,
      updated_by integer NOT NULL REFERENCES users(id),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CHECK ((holiday_accrued IS NULL) = (holiday_remaining IS NULL)),
      PRIMARY KEY (person_id, week_start)
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_workforce_input_revisions (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      person_id integer NOT NULL REFERENCES hr_people(id),
      week_start date NOT NULL,
      actor_id integer NOT NULL REFERENCES users(id),
      saved_at timestamptz NOT NULL DEFAULT now(),
      snapshot jsonb NOT NULL
    )`,
  ]).catch((error) => { ready = undefined; throw error; });
  await ready;
  return sql;
}

export async function listWorkforceInputs(weekStart: string) {
  const sql = await workforceInputsDatabase();
  return await sql`SELECT person_id, week_start::text, roster_hours, holiday_accrued,
    holiday_remaining, roster_source, holiday_source FROM hr_workforce_inputs
    WHERE week_start=${weekStart}::date` as WorkforceInput[];
}

export async function workforceInputPeople(start: string, end: string) {
  const sql = await workflowsDatabase();
  return await sql`SELECT p.id,p.name,s.name AS store,p.start_date::text,
    (p.archived_at AT TIME ZONE 'Europe/Dublin')::date::text AS archived_date,
    CASE WHEN lp.completed_at IS NOT NULL AND lp.cancelled_at IS NULL THEN lp.last_day::text END AS confirmed_last_day
    FROM hr_people p LEFT JOIN stores s ON s.id=p.store_id
    LEFT JOIN hr_leaver_plans lp ON lp.person_id=p.id
    WHERE (p.start_date IS NULL OR p.start_date<=${end}::date)
      AND coalesce(CASE WHEN lp.completed_at IS NOT NULL AND lp.cancelled_at IS NULL THEN lp.last_day END,
        (p.archived_at AT TIME ZONE 'Europe/Dublin')::date, 'infinity'::date)>=${start}::date
    ORDER BY s.name NULLS LAST,p.name,p.id` as {
      id: number; name: string; store: string | null; start_date: string | null;
      archived_date: string | null; confirmed_last_day: string | null;
    }[];
}
