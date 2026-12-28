import { attendancePeriods } from './hrAttendance';

export function lastCompletedWeek(today: string) {
  const end = new Date(attendancePeriods(today).weekStart + 'T00:00:00Z');
  end.setUTCDate(end.getUTCDate() - 1);
  return attendancePeriods(end.toISOString().slice(0, 10));
}

export function employedDuringWeek(person: { start_date: string | null; archived_date: string | null; confirmed_last_day: string | null }, start: string, end: string) {
  const finish = person.confirmed_last_day ?? person.archived_date;
  return (!person.start_date || person.start_date <= end) && (!finish || finish >= start);
}

export type WorkforceInput = {
  person_id: number;
  week_start: string;
  roster_hours: number | string | null;
  holiday_accrued: number | string | null;
  holiday_remaining: number | string | null;
  roster_source: string | null;
  holiday_source: string | null;
};
