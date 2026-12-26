import 'server-only';

import { neon } from '@neondatabase/serverless';
import { dublinDate } from '@/lib/hrTypes';

let ready: Promise<unknown> | undefined;

export async function staffInputDatabase() {
  const connection = process.env.DATABASE_URL;
  if (!connection) throw new Error('DATABASE_URL is required for staff input.');
  const sql = neon(connection);
  ready ??= sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431903)`,
    sql`CREATE TABLE IF NOT EXISTS staff_feedback (
      id uuid PRIMARY KEY,
      message text NOT NULL,
      received_on date NOT NULL,
      reviewed boolean NOT NULL DEFAULT false
    )`,
    sql`CREATE TABLE IF NOT EXISTS staff_feedback_mail (
      feedback_id uuid NOT NULL REFERENCES staff_feedback(id) ON DELETE CASCADE,
      director_id integer NOT NULL,
      claimed_at timestamptz,
      sent_at timestamptz,
      PRIMARY KEY (feedback_id, director_id)
    )`,
    sql`CREATE TABLE IF NOT EXISTS business_ideas (
      id uuid PRIMARY KEY,
      title text NOT NULL,
      idea text NOT NULL,
      benefit text NOT NULL,
      contact text,
      submitted_on date NOT NULL,
      status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewing', 'planned', 'implemented', 'closed'))
    )`,
    sql`CREATE TABLE IF NOT EXISTS business_idea_mail_settings (
      id boolean PRIMARY KEY CHECK (id),
      recipient_ids integer[],
      version integer NOT NULL,
      updated_by integer NOT NULL REFERENCES users(id)
    )`,
    sql`CREATE TABLE IF NOT EXISTS business_idea_mail (
      idea_id uuid NOT NULL REFERENCES business_ideas(id) ON DELETE CASCADE,
      recipient_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      queued_at timestamptz NOT NULL DEFAULT now(),
      claimed_at timestamptz,
      sent_at timestamptz,
      PRIMARY KEY (idea_id, recipient_id)
    )`,
    sql`CREATE INDEX IF NOT EXISTS business_idea_pending_mail ON business_idea_mail (queued_at, recipient_id) WHERE sent_at IS NULL`,
    sql`CREATE OR REPLACE VIEW business_idea_mail_recipients AS
      SELECT u.id, u.email FROM users u LEFT JOIN business_idea_mail_settings s ON s.id
      WHERE u.isactive AND u.role IN ('director','super_admin') AND trim(u.email)<>''
        AND CASE WHEN s.recipient_ids IS NULL THEN u.role='director' ELSE u.id=ANY(s.recipient_ids) END`,
    sql`CREATE INDEX IF NOT EXISTS business_ideas_status ON business_ideas (status, submitted_on)`,
    sql`CREATE INDEX IF NOT EXISTS staff_feedback_date ON staff_feedback (reviewed, received_on)`,
    sql`CREATE INDEX IF NOT EXISTS staff_feedback_pending_mail ON staff_feedback_mail (director_id) WHERE sent_at IS NULL`,
    sql`CREATE TABLE IF NOT EXISTS staff_input_limits (
      channel text NOT NULL,
      day date NOT NULL,
      count integer NOT NULL,
      PRIMARY KEY (channel, day)
    )`,
  ]).catch((error) => {
    ready = undefined;
    throw error;
  });
  await ready;
  return sql;
}

export const ideaStatuses = {
  new: 'New',
  reviewing: 'Under review',
  planned: 'Planned',
  implemented: 'Implemented',
  closed: 'Closed',
} as const;

export type IdeaStatus = keyof typeof ideaStatuses;

export function validSubmissionId(id: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}

export async function addStaffFeedback(id: string, message: string) {
  const sql = await staffInputDatabase();
  const day = dublinDate();
  const [result] = await sql`
    WITH existing AS (
      SELECT id FROM staff_feedback WHERE id = ${id}::uuid
    ), allowance AS (
      INSERT INTO staff_input_limits AS counter (channel, day, count)
      SELECT 'feedback', ${day}, 1 WHERE NOT EXISTS (SELECT 1 FROM existing)
      ON CONFLICT (channel, day) DO UPDATE SET count = counter.count + 1
      WHERE counter.count < 150 RETURNING count
    ), submitted AS (
      INSERT INTO staff_feedback (id, message, received_on)
      SELECT ${id}::uuid, ${message}, ${day} FROM allowance
      ON CONFLICT (id) DO NOTHING RETURNING id
    ), queued AS (
      INSERT INTO staff_feedback_mail (feedback_id, director_id)
      SELECT f.id, u.id FROM submitted f CROSS JOIN users u
      WHERE u.role = 'director' AND u.isactive AND trim(u.email) <> ''
    )
    SELECT id FROM submitted UNION ALL SELECT id FROM existing
  `;
  return Boolean(result);
}

export function ideaNotificationsEnabled() {
  return process.env.VERCEL_ENV === 'production';
}

export async function addBusinessIdea(input: {
  id: string; title: string; idea: string; benefit: string; contact: string | null; publicForm: boolean;
}) {
  const sql = await staffInputDatabase();
  const { id, title, idea, benefit, contact, publicForm } = input;
  const day = dublinDate();
  const [result] = await sql`
    WITH existing AS (
      SELECT id FROM business_ideas WHERE id = ${id}::uuid
    ), allowance AS (
      INSERT INTO staff_input_limits AS counter (channel, day, count)
      SELECT ${publicForm ? 'public-ideas' : 'staff-ideas'}, ${day}, 1 WHERE NOT EXISTS (SELECT 1 FROM existing)
      ON CONFLICT (channel, day) DO UPDATE SET count = counter.count + 1
      WHERE counter.count < ${publicForm ? 60 : 150} RETURNING count
    ), submitted AS (
      INSERT INTO business_ideas (id, title, idea, benefit, contact, submitted_on)
      SELECT ${id}::uuid, ${title}, ${idea}, ${benefit}, ${contact}, ${day} FROM allowance
      ON CONFLICT (id) DO NOTHING RETURNING id
    ), queued AS (
      INSERT INTO business_idea_mail (idea_id, recipient_id)
      SELECT i.id, r.id FROM submitted i CROSS JOIN business_idea_mail_recipients r
      WHERE ${ideaNotificationsEnabled()} ON CONFLICT DO NOTHING
    )
    SELECT id FROM submitted UNION ALL SELECT id FROM existing
  `;
  return Boolean(result);
}
