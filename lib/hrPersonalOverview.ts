import { attendancePeriods, attendanceTotals, type AttendanceEntry } from './hrAttendance';
import { currentWorkforceRecord, relevantWorkforceRecord, type WorkforceRecord } from './hrWorkforce';
import { daysUntil, isDue } from './hrTypes';
import { lastCompletedWeek } from './hrWorkforceInputs';

export type PersonalAttendance = Pick<AttendanceEntry, 'work_date' | 'kind' | 'status' | 'late_minutes' | 'scheduled_hours' | 'sick_pay'>;
export type PersonalRecord = WorkforceRecord & { id: number };
export type PersonalHoliday = {
  week_start: string;
  holiday_accrued: number | string;
  holiday_remaining: number | string;
};

export function personalOverview(today: string, attendance: PersonalAttendance[], records: PersonalRecord[], holiday: PersonalHoliday | null, rosterHours: number | string | null) {
  const week = lastCompletedWeek(today);
  const relevant = records.filter(relevantWorkforceRecord).filter(record => record.status !== 'exempt' && record.status !== 'draft');
  const current = relevant.filter(record => currentWorkforceRecord(record, today)).length;
  const items = relevant.flatMap(record => {
    const days = record.due_date && isDue(record.kind, record.status) ? daysUntil(record.due_date, today) : null;
    const urgency: 'Overdue' | 'Needs attention' | 'Due soon' | null = days !== null && days < 0 ? 'Overdue'
      : !currentWorkforceRecord(record, today) ? 'Needs attention'
      : days !== null && days <= 30 ? 'Due soon' : null;
    return urgency ? [{ ...record, urgency }] : [];
  });
  const priority = { Overdue: 0, 'Needs attention': 1, 'Due soon': 2 };
  items.sort((a, b) => priority[a.urgency] - priority[b.urgency] ||
    (a.due_date ?? '9999-12-31').localeCompare(b.due_date ?? '9999-12-31') || a.id - b.id);

  const weekly = attendance.filter(row => row.work_date >= week.weekStart && row.work_date <= week.weekEnd);
  const annual = attendance.filter(row => row.work_date.startsWith(today.slice(0, 4)) && row.work_date <= today);
  return {
    today, week, weekly: attendanceTotals(weekly), annual: attendanceTotals(annual),
    rosterHours: rosterHours === null ? null : Number(rosterHours),
    holiday: holiday ? {
      accrued: Number(holiday.holiday_accrued),
      remaining: Number(holiday.holiday_remaining),
      asOf: attendancePeriods(holiday.week_start).weekEnd,
      newerWeekMissing: holiday.week_start < week.weekStart,
    } : null,
    training: { current, total: relevant.length, items },
  };
}
