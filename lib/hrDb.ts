import 'server-only';

import { neon } from '@neondatabase/serverless';
import type { RecordKind, RecordStatus } from '@/lib/hrTypes';

// Keep employee records separate from legacy expense accounts and shared store logins.
let ready: Promise<unknown> | undefined;

export async function hrDatabase() {
  const connection = process.env.DATABASE_URL;
  if (!connection) throw new Error('DATABASE_URL is required for HR.');
  const sql = neon(connection);
  ready ??= sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431902)`,
    sql`CREATE TABLE IF NOT EXISTS hr_people (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      user_id integer UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      store_id integer REFERENCES stores(id),
      name text NOT NULL,
      title text NOT NULL,
      start_date date,
      archived_at timestamptz
    )`,
    sql`ALTER TABLE hr_people ADD COLUMN IF NOT EXISTS secondary_store_ids integer[] NOT NULL DEFAULT '{}'`,
    sql`CREATE TABLE IF NOT EXISTS hr_profile_contacts (
      person_id integer PRIMARY KEY REFERENCES hr_people(id) ON DELETE CASCADE,
      email text NOT NULL,
      phone text NOT NULL,
      address text NOT NULL,
      postcode text NOT NULL,
      country text NOT NULL
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_profile_photos (
      person_id integer PRIMARY KEY REFERENCES hr_people(id) ON DELETE CASCADE,
      contents bytea NOT NULL
    )`,
    sql`ALTER TABLE hr_profile_photos ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT clock_timestamp()`,
    sql`CREATE TABLE IF NOT EXISTS hr_store_leads (
      user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      store_id integer NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      PRIMARY KEY (user_id, store_id)
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_records (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      person_id integer NOT NULL REFERENCES hr_people(id),
      kind text NOT NULL,
      title text NOT NULL,
      status text NOT NULL,
      due_date date,
      notes text NOT NULL DEFAULT '',
      score integer CHECK (score BETWEEN 1 AND 5),
      employee_owner boolean NOT NULL DEFAULT false,
      employee_visible boolean NOT NULL DEFAULT true,
      acknowledged_at timestamptz,
      version integer NOT NULL DEFAULT 1
    )`,
    sql`CREATE INDEX IF NOT EXISTS hr_records_person ON hr_records(person_id)`,
    sql`CREATE TABLE IF NOT EXISTS hr_files (
      record_id integer PRIMARY KEY REFERENCES hr_records(id),
      contents bytea NOT NULL,
      employee_visible boolean NOT NULL DEFAULT false
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_events (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      person_id integer NOT NULL,
      record_id integer,
      actor integer NOT NULL,
      event text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_portal_access_events (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      user_id integer NOT NULL,
      actor_id integer NOT NULL,
      granted boolean NOT NULL,
      changed_at timestamptz NOT NULL DEFAULT now()
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_digest_deliveries (
      digest_date date NOT NULL,
      user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      claimed_at timestamptz NOT NULL DEFAULT now(),
      sent_at timestamptz,
      PRIMARY KEY (digest_date, user_id)
    )`,
  ]).catch((error) => {
    ready = undefined;
    throw error;
  });
  await ready;
  return sql;
}

export type HrPerson = {
  id: number;
  user_id: number | null;
  store_id: number | null;
  store: string | null;
  secondary_store_ids: number[];
  secondary_stores: string[];
  name: string;
  title: string;
  start_date: string | null;
  archived_at: string | null;
};

export type HrRecord = {
  id: number;
  person_id: number;
  kind: RecordKind;
  title: string;
  status: RecordStatus;
  due_date: string | null;
  notes: string;
  score: number | null;
  employee_owner: boolean;
  employee_visible: boolean;
  acknowledged_at: string | null;
  version: number;
  has_file: boolean;
};
