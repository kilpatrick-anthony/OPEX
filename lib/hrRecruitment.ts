import 'server-only';
import { hrDatabase } from '@/lib/hrDb';
import { dublinDate } from '@/lib/hrTypes';

export type Vacancy = {
  id: string;
  title: string;
  description: string;
  location: string;
  employer: string;
  terms: string;
  apply_url: string;
  closing: string | null;
};

export type Posting = Vacancy & {
  state: 'template' | 'draft' | 'published' | 'closed';
  revision: number;
};

export const stages = ['New', 'Shortlisted', 'Interview', 'Offer', 'Accepted', 'Declined', 'Withdrawn', 'Unsuccessful'] as const;

let ready: Promise<unknown> | undefined;
export async function recruitmentDb() {
  const sql = await hrDatabase();
  ready ??= sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431923)`,
    sql`CREATE TABLE IF NOT EXISTS hr_vacancies (
      id uuid PRIMARY KEY,
      title text NOT NULL,
      description text NOT NULL,
      location text NOT NULL,
      employer text NOT NULL,
      terms text NOT NULL,
      apply_url text NOT NULL,
      closing date,
      state text NOT NULL CHECK (state IN ('template','draft','published','closed')),
      revision integer NOT NULL DEFAULT 1,
      updated_at timestamptz NOT NULL DEFAULT now(),
      updated_by integer NOT NULL
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_applications (
      id uuid PRIMARY KEY,
      vacancy uuid NOT NULL REFERENCES hr_vacancies(id),
      name text NOT NULL, email text NOT NULL, phone text NOT NULL,
      cv bytea NOT NULL, source text NOT NULL,
      stage text NOT NULL DEFAULT 'New',
      interview timestamp, offer text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT '',
      person_id integer UNIQUE REFERENCES hr_people(id),
      created_at timestamptz NOT NULL DEFAULT now(),
      changed_at timestamptz NOT NULL DEFAULT now(),
      changed_by integer, revision integer NOT NULL DEFAULT 1,
      UNIQUE(vacancy,email)
    )`,
    sql`CREATE INDEX IF NOT EXISTS hr_application_dates ON hr_applications(created_at)`,
  ]).catch(error => { ready = undefined; throw error; });
  await ready;
  return sql;
}

export async function publicVacancies() {
  const sql = await recruitmentDb();
  return await sql`
    SELECT id, title, description, location, employer, terms, apply_url, closing::text
    FROM hr_vacancies WHERE state = 'published'
      AND (closing IS NULL OR closing >= ${dublinDate()}::date)
    ORDER BY location, title, id
  ` as Vacancy[];
}

export function validApplicationLink(value: string) {
  try {
    const url = new URL(value);
    return /^https:\/\//i.test(value) && url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}
