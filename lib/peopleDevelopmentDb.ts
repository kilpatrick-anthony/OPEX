import 'server-only';

import { getInternalUser } from '@/lib/internalUser';
import { getHrActor, type HrActor } from '@/lib/hrAccess';
import { hrDatabase } from '@/lib/hrDb';

let ready: Promise<unknown> | undefined;
export async function developmentDatabase() {
  const sql = await hrDatabase();
  ready ??= sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431904)`,
    sql`CREATE TABLE IF NOT EXISTS hr_shift_tasks (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      person_id integer NOT NULL REFERENCES hr_people(id) ON DELETE CASCADE,
      store_id integer REFERENCES stores(id),
      shift integer CHECK (shift BETWEEN 1 AND 5),
      title text NOT NULL,
      skill text,
      finding_id integer,
      finding_title text,
      status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','ready','complete')),
      evidence text NOT NULL DEFAULT '',
      assigned_at timestamptz NOT NULL DEFAULT now(),
      completed_at timestamptz,
      completed_by integer REFERENCES users(id),
      UNIQUE NULLS NOT DISTINCT (person_id, store_id, shift, finding_id)
    )`,
    sql`ALTER TABLE hr_shift_tasks ADD COLUMN IF NOT EXISTS lesson_key text`,
    sql`ALTER TABLE hr_shift_tasks ADD COLUMN IF NOT EXISTS quiz_passed_at timestamptz`,
    sql`CREATE TABLE IF NOT EXISTS hr_skill_checks (
      person_id integer NOT NULL REFERENCES hr_people(id) ON DELETE CASCADE,
      skill text NOT NULL,
      location integer NOT NULL DEFAULT 0,
      status text NOT NULL CHECK (status IN ('learning','signed_off','trainer')),
      evidence text NOT NULL DEFAULT '',
      signed_by integer NOT NULL REFERENCES users(id),
      signed_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (person_id, skill, location)
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_notices (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      title text NOT NULL,
      body text NOT NULL,
      store_id integer REFERENCES stores(id),
      audience text NOT NULL CHECK (audience IN ('all','leads','team')),
      requires_ack boolean NOT NULL DEFAULT false,
      published_at timestamptz NOT NULL DEFAULT now(),
      archived boolean NOT NULL DEFAULT false
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_notice_receipts (
      notice_id integer NOT NULL REFERENCES hr_notices(id) ON DELETE CASCADE,
      user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      acknowledged_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (notice_id, user_id)
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_handbook_articles (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      previous_id integer UNIQUE REFERENCES hr_handbook_articles(id),
      title text NOT NULL,
      body text NOT NULL,
      category text NOT NULL,
      store_id integer REFERENCES stores(id),
      revision integer NOT NULL DEFAULT 1,
      published_at timestamptz NOT NULL DEFAULT now(),
      archived boolean NOT NULL DEFAULT false
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_culture_surveys (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      title text NOT NULL,
      intro text NOT NULL,
      opens date NOT NULL,
      closes date NOT NULL CHECK (closes >= opens),
      published boolean NOT NULL DEFAULT false,
      closed boolean NOT NULL DEFAULT false,
      questions jsonb NOT NULL,
      prompts jsonb NOT NULL,
      summary text NOT NULL DEFAULT ''
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_culture_staff_updates (
      survey_id integer PRIMARY KEY REFERENCES hr_culture_surveys(id) ON DELETE CASCADE,
      draft jsonb NOT NULL,
      published jsonb,
      published_at timestamptz,
      edited_by integer NOT NULL REFERENCES users(id)
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_culture_participation (
      survey_id integer NOT NULL REFERENCES hr_culture_surveys(id) ON DELETE CASCADE,
      account_id integer NOT NULL REFERENCES users(id),
      PRIMARY KEY (survey_id, account_id)
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_culture_responses (
      id uuid PRIMARY KEY,
      survey_id integer NOT NULL REFERENCES hr_culture_surveys(id) ON DELETE CASCADE,
      ratings jsonb NOT NULL,
      comments jsonb NOT NULL
    )`,
    sql`CREATE INDEX IF NOT EXISTS hr_culture_responses_survey ON hr_culture_responses(survey_id)`,
    sql`CREATE TABLE IF NOT EXISTS hr_culture_actions (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      survey_id integer NOT NULL REFERENCES hr_culture_surveys(id) ON DELETE CASCADE,
      title text NOT NULL,
      owner integer NOT NULL REFERENCES users(id),
      due date NOT NULL,
      status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','complete')),
      update_note text NOT NULL DEFAULT ''
    )`,
  ]).catch((error) => { ready = undefined; throw error; });
  await ready;
  return sql;
}

export type DevelopmentActor = { user: NonNullable<Awaited<ReturnType<typeof getInternalUser>>>; hr: HrActor | null; locations: number[]; leader: boolean; editor: boolean; eligible: boolean };

export async function getDevelopmentActor(): Promise<DevelopmentActor | null> {
  const user = await getInternalUser();
  if (!user) return null;
  const hr = await getHrActor();
  const sql = await hrDatabase();
  const [row] = await sql`
    SELECT u.storeid, p.id, p.archived_at, p.store_id, p.secondary_store_ids FROM users u
    LEFT JOIN hr_people p ON p.user_id = u.id WHERE u.id = ${user.id}
  `;
  const locations: number[] = row?.archived_at ? [] :
    [...new Set([row?.id ? row.store_id : row?.storeid, ...(row?.secondary_store_ids ?? []), ...(hr?.stores ?? [])]
      .filter((id): id is number => typeof id === 'number'))];
  const editor = user.role === 'director' || user.role === 'super_admin';
  return { user, hr, locations, editor, leader: editor || !!hr?.stores.length, eligible: user.role !== 'manager' && !row?.archived_at };
}

export function textField(form: FormData, key: string) {
  return String(form.get(key) ?? '').trim();
}

export function formId(raw: string | number | null | undefined) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 && id <= 2_147_483_647 ? id : null;
}

export function isDate(value: string) {
  return !value.startsWith('0000') && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
}
