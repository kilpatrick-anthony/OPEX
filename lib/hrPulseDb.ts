import 'server-only';

import { cache } from 'react';

import { hrDatabase } from '@/lib/hrDb';
import { getHrActor, type HrActor } from '@/lib/hrAccess';
import { dublinDate } from '@/lib/hrTypes';
import { defaultPulseQuestion, pulseDateOffset, pulseWeek, reportPulseBuckets, type PulseBucket } from '@/lib/hrPulse';

let ready: Promise<unknown> | undefined;
export async function pulseDatabase() {
  const sql = await hrDatabase();
  ready ??= sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431922)`,
    sql`CREATE TABLE IF NOT EXISTS hr_pulse_settings (
      id boolean PRIMARY KEY DEFAULT true CHECK (id),
      enabled boolean NOT NULL DEFAULT true,
      questions jsonb NOT NULL
    )`,
    sql`INSERT INTO hr_pulse_settings (id,questions) VALUES (true,${JSON.stringify([defaultPulseQuestion])}::jsonb)
      ON CONFLICT DO NOTHING`,
    sql`CREATE TABLE IF NOT EXISTS hr_pulse_weeks (
      week_start date PRIMARY KEY CHECK (extract(isodow FROM week_start)=1),
      question text NOT NULL
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_pulse_recipients (
      week_start date NOT NULL REFERENCES hr_pulse_weeks(week_start),
      account_id integer NOT NULL,
      store_id integer NOT NULL,
      store_name text NOT NULL,
      responded boolean NOT NULL DEFAULT false,
      PRIMARY KEY (week_start,account_id)
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_pulse_cohorts (
      week_start date NOT NULL REFERENCES hr_pulse_weeks(week_start),
      store_id integer NOT NULL,
      store_name text NOT NULL,
      invited integer NOT NULL CHECK (invited>0),
      PRIMARY KEY (week_start,store_id)
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_pulse_totals (
      week_start date NOT NULL REFERENCES hr_pulse_weeks(week_start),
      store_id integer NOT NULL,
      responses integer NOT NULL CHECK (responses>0),
      points integer NOT NULL CHECK (points BETWEEN responses AND responses*5),
      PRIMARY KEY (week_start,store_id)
    )`,
  ]).catch(error => { ready = undefined; throw error; });
  await ready;
  return sql;
}

export const ensureCurrentPulse = cache(async () => {
  const sql = await pulseDatabase();
  const today = dublinDate();
  const week = pulseWeek(today);
  // One transaction creates the question and its fixed eligible cohort, even with concurrent requests.
  await sql`
    WITH created AS (
      INSERT INTO hr_pulse_weeks (week_start,question)
      SELECT ${week}::date, questions->>(((${week}::date - DATE '2020-01-06')/7) % jsonb_array_length(questions))
      FROM hr_pulse_settings
      WHERE enabled AND jsonb_array_length(questions)>0
      ON CONFLICT DO NOTHING RETURNING week_start
    ), invited AS (
      INSERT INTO hr_pulse_recipients (week_start,account_id,store_id,store_name)
    SELECT c.week_start,u.id,coalesce(p.store_id,0),coalesce(s.name,'Field based / unassigned')
      FROM created c CROSS JOIN hr_people p JOIN users u ON u.id=p.user_id
      LEFT JOIN stores s ON s.id=p.store_id
    WHERE p.archived_at IS NULL AND (p.start_date IS NULL OR p.start_date<=${today}::date)
      AND u.isactive AND u.role<>'manager'
      AND (u.role='super_admin' OR 'hr'=ANY(regexp_split_to_array(lower(trim(u.portalaccess)), '\\s*,\\s*')))
      RETURNING week_start,store_id,store_name
    )
    INSERT INTO hr_pulse_cohorts (week_start,store_id,store_name,invited)
    SELECT week_start,store_id,min(store_name),count(*)::integer FROM invited
    GROUP BY week_start,store_id
  `;
  // Closed-week denominators are retained as aggregate counts only.
  await sql`DELETE FROM hr_pulse_recipients WHERE week_start<${week}::date`;
  return { sql, week };
});

export const getMyPulse = cache(async (actor?: HrActor | null) => {
  const current = actor === undefined ? await getHrActor() : actor;
  if (!current?.personId) return null;
  const { sql, week } = await ensureCurrentPulse();
  const [record] = await sql`SELECT w.week_start::text,w.question,r.responded
    FROM hr_pulse_weeks w JOIN hr_pulse_recipients r USING (week_start)
    WHERE w.week_start=${week}::date AND r.account_id=${current.id}` as { week_start: string; question: string; responded: boolean }[];
  return record || null;
});

export async function recordPulse(actor: HrActor, week: string, score: number) {
  if (!actor.personId || week !== pulseWeek(dublinDate()) || !Number.isInteger(score) || score<1 || score>5) return false;
  const sql = await pulseDatabase();
  // Claim the invitation and update its aggregate together. No individual score or timestamp is stored.
  const [row] = await sql`
    WITH claimed AS (
      UPDATE hr_pulse_recipients SET responded=true
      WHERE week_start=${week}::date AND account_id=${actor.id} AND NOT responded
        AND week_start=date_trunc('week',now() AT TIME ZONE 'Europe/Dublin')::date
        AND EXISTS (SELECT 1 FROM hr_people p JOIN users u ON u.id=p.user_id
          WHERE p.id=${actor.personId} AND u.id=${actor.id} AND p.archived_at IS NULL AND u.isactive
          AND u.role<>'manager' AND (u.role='super_admin' OR 'hr'=ANY(regexp_split_to_array(lower(trim(u.portalaccess)), '\\s*,\\s*'))))
      RETURNING week_start,store_id
    ), tallied AS (
      INSERT INTO hr_pulse_totals AS tally (week_start,store_id,responses,points)
      SELECT week_start,store_id,1,${score}::integer FROM claimed
      ON CONFLICT (week_start,store_id) DO UPDATE SET responses=tally.responses+1,points=tally.points+excluded.points
      RETURNING 1
    )
    SELECT EXISTS (SELECT 1 FROM tallied) AS saved
  `;
  return row.saved === true;
}

export async function getPulseSettings(actor: HrActor) {
  if (!actor.isDirector) return null;
  const sql = await pulseDatabase();
  const [settings] = await sql`SELECT enabled,questions FROM hr_pulse_settings` as { enabled: boolean; questions: string[] }[];
  return settings;
}

export async function savePulseSettings(actor: HrActor, enabled: boolean, questions: string[]) {
  if (!actor.isDirector) return false;
  const sql = await pulseDatabase();
  await sql`UPDATE hr_pulse_settings SET enabled=${enabled},questions=${JSON.stringify(questions)}::jsonb WHERE id`;
  return true;
}

export async function getPulseReport(actor: HrActor, weeks: 2 | 4 | 8 | 12) {
  if (!actor.isDirector && !actor.stores.length) return [];
  const { sql, week } = await ensureCurrentPulse();
  const first = pulseDateOffset(week,-7*weeks);
  const rows = await sql`
    WITH cohorts AS (
      SELECT week_start,store_id,store_name AS name,invited
      FROM hr_pulse_cohorts
      WHERE week_start>=${first}::date AND week_start<${week}::date
        AND (${actor.isDirector} OR store_id=ANY(${actor.stores}::integer[]))
    )
    SELECT w.week_start::text,w.question,c.store_id,c.name,c.invited,
      coalesce(t.responses,0)::integer AS responses,coalesce(t.points,0)::integer AS points
    FROM cohorts c JOIN hr_pulse_weeks w USING (week_start)
    LEFT JOIN hr_pulse_totals t ON t.week_start=c.week_start AND t.store_id=c.store_id
    ORDER BY w.week_start DESC,c.name
  ` as (PulseBucket & { week_start: string; question: string })[];
  return [...new Set(rows.map(row => row.week_start))].map(weekStart => {
    const buckets = rows.filter(row => row.week_start === weekStart);
    return { weekStart, question: buckets[0].question, ...reportPulseBuckets(buckets, actor.isDirector) };
  });
}
