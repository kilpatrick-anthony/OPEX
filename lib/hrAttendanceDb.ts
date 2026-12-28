import 'server-only';

import { hrDatabase } from '@/lib/hrDb';
import type { AttendanceEntry } from '@/lib/hrAttendance';

let ready: Promise<unknown> | undefined;
export async function attendanceDatabase() {
  const sql = await hrDatabase();
  ready ??= sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431919)`,
    sql`CREATE TABLE IF NOT EXISTS hr_attendance (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      person_id integer NOT NULL REFERENCES hr_people(id),
      work_date date NOT NULL,
      location text NOT NULL,
      employer text NOT NULL,
      kind text NOT NULL CHECK (kind IN ('punctuality','sickness')),
      shift_key text NOT NULL,
      status text NOT NULL CHECK (status IN ('verified','excused','pending','paid','unpaid')),
      scheduled_start text,
      actual_start text,
      late_minutes integer CHECK (late_minutes >= 0),
      scheduled_hours numeric(5,2) CHECK (scheduled_hours > 0 AND scheduled_hours <= 24),
      certified boolean,
      normal_daily_pay numeric(10,2) CHECK (normal_daily_pay >= 0),
      sick_pay numeric(10,2) CHECK (sick_pay >= 0),
      source text NOT NULL,
      updated_by integer NOT NULL REFERENCES users(id),
      updated_at timestamptz NOT NULL DEFAULT now(),
      voided_at timestamptz,
      UNIQUE(person_id, work_date, employer, kind, shift_key)
    )`,
    sql`CREATE INDEX IF NOT EXISTS hr_attendance_date ON hr_attendance(work_date, person_id)`,
    sql`CREATE TABLE IF NOT EXISTS hr_attendance_revisions (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      attendance_id integer NOT NULL REFERENCES hr_attendance(id),
      actor_id integer NOT NULL REFERENCES users(id),
      saved_at timestamptz NOT NULL DEFAULT now(),
      snapshot jsonb NOT NULL
    )`,
  ]).catch((error) => { ready = undefined; throw error; });
  await ready;
  return sql;
}

export async function listAttendance(start: string, end: string) {
  const sql = await attendanceDatabase();
  return await sql`SELECT id,person_id,work_date::text,location,employer,kind,status,scheduled_start,actual_start,
    late_minutes,scheduled_hours,certified,normal_daily_pay,sick_pay,source
    FROM hr_attendance WHERE work_date BETWEEN ${start}::date AND ${end}::date AND voided_at IS NULL
    ORDER BY work_date DESC, person_id, id DESC` as AttendanceEntry[];
}
