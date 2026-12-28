export const sickLeaveDays = 5;
export const sickPayDailyCap = 110;

export function statutorySickPay(normalDailyPay: number) {
  return Math.min(sickPayDailyCap, Math.round(normalDailyPay * 70) / 100);
}

export function clockMinutes(time: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function attendancePeriods(date: string) {
  const day = new Date(`${date}T00:00:00Z`);
  const monday = new Date(day);
  monday.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  const iso = (value: Date) => value.toISOString().slice(0, 10);
  const year = date.slice(0, 4);
  return { weekStart: iso(monday), weekEnd: iso(sunday), month: date.slice(0, 7), year };
}

export type AttendanceEntry = {
  id: number;
  person_id: number;
  work_date: string;
  location: string;
  employer: string;
  kind: 'punctuality' | 'sickness';
  status: 'verified' | 'excused' | 'pending' | 'paid' | 'unpaid';
  scheduled_start: string | null;
  actual_start: string | null;
  late_minutes: number | null;
  scheduled_hours: string | number | null;
  certified: boolean | null;
  normal_daily_pay: string | number | null;
  sick_pay: string | number | null;
  source: string;
};

export function attendanceTotals(entries: Pick<AttendanceEntry, 'kind' | 'status' | 'late_minutes' | 'scheduled_hours' | 'sick_pay'>[]) {
  const late = entries.filter(row => row.kind === 'punctuality' && row.status === 'verified' && Number(row.late_minutes) > 0);
  const sickness = entries.filter(row => row.kind === 'sickness');
  return {
    records: entries.length,
    lateShifts: late.length,
    lateMinutes: late.reduce((sum, row) => sum + Number(row.late_minutes), 0),
    paid: sickness.filter(row => row.status === 'paid').length,
    unpaid: sickness.filter(row => row.status === 'unpaid').length,
    sickHours: sickness.filter(row => row.status !== 'pending').reduce((sum, row) => sum + Number(row.scheduled_hours), 0),
    sickPay: sickness.filter(row => row.status === 'paid').reduce((sum, row) => sum + Number(row.sick_pay), 0),
    pending: entries.filter(row => row.status === 'pending').length,
  };
}
