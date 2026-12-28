import 'server-only';

import { getHrActor } from '@/lib/hrAccess';
import { attendanceDatabase } from '@/lib/hrAttendanceDb';
import { documentDatabase } from '@/lib/hrDocumentDb';
import { dublinDate } from '@/lib/hrTypes';
import { lastCompletedWeek } from '@/lib/hrWorkforceInputs';
import { workforceInputsDatabase } from '@/lib/hrWorkforceInputsDb';
import { personalOverview, type PersonalAttendance, type PersonalHoliday, type PersonalRecord } from '@/lib/hrPersonalOverview';

export async function getMyHrOverview() {
  const actor = await getHrActor();
  if (!actor?.personId) return null;
  const today = dublinDate();
  const week = lastCompletedWeek(today);
  const yearStart = today.slice(0, 4) + '-01-01';
  const sql = await attendanceDatabase();
  await workforceInputsDatabase();
  await documentDatabase();

  // Every subquery is tied to the active profile of the authenticated account.
  const [row] = await sql`
    SELECT p.id,p.name,p.title,p.start_date::text,s.name AS store,
      ARRAY(SELECT extra.name FROM stores extra WHERE extra.id=ANY(p.secondary_store_ids) ORDER BY extra.name) AS secondary_stores,
      (SELECT i.roster_hours FROM hr_workforce_inputs i
        WHERE i.person_id=p.id AND i.week_start=${week.weekStart}::date) AS roster_hours,
      (SELECT jsonb_build_object('week_start',i.week_start::text,'holiday_accrued',i.holiday_accrued,'holiday_remaining',i.holiday_remaining)
        FROM hr_workforce_inputs i WHERE i.person_id=p.id AND i.week_start<=${week.weekStart}::date
          AND i.holiday_accrued IS NOT NULL AND i.holiday_remaining IS NOT NULL
        ORDER BY i.week_start DESC LIMIT 1) AS holiday,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('work_date',a.work_date::text,'kind',a.kind,'status',a.status,
        'late_minutes',a.late_minutes,'scheduled_hours',a.scheduled_hours,'sick_pay',a.sick_pay)), '[]'::jsonb)
        FROM hr_attendance a WHERE a.person_id=p.id AND a.voided_at IS NULL
          AND a.work_date BETWEEN ${week.weekStart < yearStart ? week.weekStart : yearStart}::date AND ${today}::date) AS attendance,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'person_id',r.person_id,'title',r.title,
        'kind',r.kind,'status',r.status,'due_date',r.due_date::text)), '[]'::jsonb)
        FROM hr_records r WHERE r.person_id=p.id AND r.employee_visible AND r.status<>'draft'
          AND r.kind IN ('requirement','training','permit')) AS records,
      (SELECT count(*)::integer FROM hr_document_issues d
        WHERE d.person_id=p.id AND d.recipient_user_id=p.user_id AND d.status='issued') AS awaiting_signature
    FROM hr_people p LEFT JOIN stores s ON s.id=p.store_id
    WHERE p.id=${actor.personId} AND p.user_id=${actor.id} AND p.archived_at IS NULL
  ` as {
    id: number; name: string; title: string; start_date: string | null; store: string | null; secondary_stores: string[];
    roster_hours: number | string | null; holiday: PersonalHoliday | null; attendance: PersonalAttendance[];
    records: PersonalRecord[]; awaiting_signature: number;
  }[];

  if (!row) return null;
  return {
    person: { id: row.id, name: row.name, title: row.title, startDate: row.start_date,
      store: row.store, secondaryStores: row.secondary_stores },
    awaitingSignature: row.awaiting_signature,
    ...personalOverview(today, row.attendance, row.records, row.holiday, row.roster_hours),
  };
}
