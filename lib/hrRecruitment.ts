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
