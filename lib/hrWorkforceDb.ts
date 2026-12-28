import 'server-only';

import type { HrActor } from '@/lib/hrAccess';
import { dublinDate } from '@/lib/hrTypes';
import { workflowsDatabase } from '@/lib/hrWorkflowsDb';
import { attendanceDatabase } from '@/lib/hrAttendanceDb';
import type { AttendanceEntry } from '@/lib/hrAttendance';
import { lastCompletedWeek, type WorkforceInput } from '@/lib/hrWorkforceInputs';
import { workforceInputsDatabase } from '@/lib/hrWorkforceInputsDb';
import { workforceSummary, type WorkforcePerson, type WorkforceRecord } from '@/lib/hrWorkforce';

export async function getWorkforceOverview(actor: HrActor) {
  const today = dublinDate();
  const week = lastCompletedWeek(today);
  const yearStart = today.slice(0, 4) + '-01-01';
  const sql = await workflowsDatabase();
  await attendanceDatabase();
  await workforceInputsDatabase();
  const [personRows, storeRows, attendanceRows, recordRows, inputRows] = await Promise.all([
    sql`SELECT p.id, p.store_id, p.start_date::text,
        (p.archived_at AT TIME ZONE 'Europe/Dublin')::date::text AS archived_date,
        CASE WHEN lp.completed_at IS NOT NULL AND lp.cancelled_at IS NULL
          THEN lp.last_day::text END AS confirmed_last_day,
        CASE WHEN lp.completed_at IS NULL AND lp.cancelled_at IS NULL
          THEN lp.last_day::text END AS planned_last_day,
        (SELECT count(*)::integer FROM hr_records r
          WHERE r.person_id=p.id AND r.kind IN ('requirement','training','permit')
            AND r.due_date < ${today}::date
            AND r.status NOT IN ('exempt','published')
            AND (r.status <> 'complete' OR r.kind IN ('training','permit'))) AS overdue_compliance
      FROM hr_people p LEFT JOIN hr_leaver_plans lp ON lp.person_id=p.id
      WHERE ${actor.isDirector} OR p.store_id=ANY(${actor.stores}::integer[])`,
    sql`SELECT id, name, isactive FROM stores
      WHERE ${actor.isDirector} OR (isactive AND id=ANY(${actor.stores}::integer[]))
      ORDER BY name`,
    sql`SELECT a.id,a.person_id,a.work_date::text,a.location,a.employer,a.kind,a.status,a.scheduled_start,
      a.actual_start,a.late_minutes,a.scheduled_hours,a.certified,a.normal_daily_pay,a.sick_pay,a.source
      FROM hr_attendance a JOIN hr_people p ON p.id=a.person_id
      WHERE a.voided_at IS NULL AND a.work_date BETWEEN ${week.weekStart < yearStart ? week.weekStart : yearStart}::date AND ${today}::date
        AND (${actor.isDirector} OR p.store_id=ANY(${actor.stores}::integer[]))`,
    sql`SELECT r.person_id,r.kind,r.title,r.status,r.due_date::text FROM hr_records r JOIN hr_people p ON p.id=r.person_id
      WHERE p.archived_at IS NULL AND r.kind IN ('requirement','training','permit')
        AND (${actor.isDirector} OR p.store_id=ANY(${actor.stores}::integer[]))`,
    sql`SELECT i.person_id,i.week_start::text,i.roster_hours,i.holiday_accrued,i.holiday_remaining,i.roster_source,i.holiday_source
      FROM hr_workforce_inputs i JOIN hr_people p ON p.id=i.person_id
      WHERE i.week_start=${week.weekStart}::date AND (${actor.isDirector} OR p.store_id=ANY(${actor.stores}::integer[]))`,
  ]);

  const data = { attendance: attendanceRows as AttendanceEntry[], records: recordRows as WorkforceRecord[], inputs: inputRows as WorkforceInput[] };
  const people = personRows as WorkforcePerson[];
  const stores = storeRows as { id: number; name: string; isactive: boolean }[];
  const locations = stores.filter((store) =>
    store.isactive || people.some((person) => person.store_id === store.id))
    .map((store) => ({
      id: String(store.id),
      name: store.name,
      inactive: !store.isactive,
      summary: workforceSummary(people.filter((person) => person.store_id === store.id), today, data),
    }));
  const field = people.filter((person) => person.store_id === null);
  if (actor.isDirector && field.length) locations.push({
    id: 'field', name: 'Field Based / unassigned', inactive: false, summary: workforceSummary(field, today, data),
  });

  return { today, week, total: workforceSummary(people, today, data), locations };
}
