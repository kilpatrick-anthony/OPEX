import 'server-only';
import { scope } from '@/lib/companyServer';
import type { HrActor } from '@/lib/hrAccess';
import { getWorkforceOverview } from '@/lib/hrWorkforceDb';
import { attendanceTotals, type AttendanceEntry } from '@/lib/hrAttendance';
import { rosterDatabase, type Shift } from '@/lib/hrRosterDb';
import { paidMinutes, plannedMinutes } from '@/lib/shiftReview';
import { offset } from '@/lib/rosterPlanning';
import { taskReport } from '@/lib/storeTasks';

export async function storeReport(actor: HrActor, week?: string, store?: string) {
  if (!actor.isDirector && !actor.stores.length) return null;
  const overview = await getWorkforceOverview(actor);
  const weeks = Array.from({ length: 13 }, (_, i) => offset(overview.week.weekStart, -7 * i));
  const start = week ?? weeks[0];
  if (!weeks.includes(start)) return null;
  const end = offset(start, 6);
  const previous = offset(start, -7);
  const options = overview.locations.map(({ id, name, inactive }) => ({
    id,
    name: name + (inactive ? ' (inactive)' : ''),
  }));
  const locations = overview.locations.filter((l) => !store || l.id === store);
  if (store && !locations.length) return null;
  const ids = locations.filter((l) => l.id !== 'field').map((l) => Number(l.id));
  const sql = await rosterDatabase();
  const [tasks, shifts, entries] = await Promise.all([
    taskReport(actor, start, end),
    sql`SELECT store_id,starts,ends,planned_unpaid,approved_at,clock_in,clock_out,unpaid,
 (starts AT TIME ZONE 'Europe/Dublin')::date::text AS day
 FROM hr_roster_shifts WHERE scope=${scope} AND store_id=ANY(${ids}::int[]) AND cancelled_at IS NULL
 AND published_at IS NOT NULL AND starts >= (${previous}::date::timestamp AT TIME ZONE 'Europe/Dublin')
 AND starts < ((${end}::date+1)::timestamp AT TIME ZONE 'Europe/Dublin')`,
    sql`SELECT p.store_id,a.kind,a.status,a.late_minutes,a.scheduled_hours
 FROM hr_attendance a JOIN hr_people p ON p.id=a.person_id
 WHERE a.voided_at IS NULL AND a.work_date BETWEEN ${start} AND ${end}
 AND (p.store_id=ANY(${ids}::int[]) OR (p.store_id IS NULL AND ${actor.isDirector && locations.some((l) => l.id === 'field')}))`,
  ]);
  const rows = locations.map(({ id, name, inactive, summary: s }) => {
    const atStore = (shifts as (Shift & { store_id: number })[]).filter((r) => String(r.store_id) === id);
    const current = atStore.filter((r) => r.day >= start);
    const prior = atStore.filter((r) => r.day < start);
    const hours = (minutes: number) => Number((minutes / 60).toFixed(2));
    const approved = current.map(paidMinutes).filter((n): n is number => n !== null);
    const last = prior.map(paidMinutes);
    const attendance = entries.filter((a) => String(a.store_id ?? 'field') === id);
    const totals = attendanceTotals(attendance as AttendanceEntry[]);
    const lateRecorded = attendance.some((a) => a.kind === 'punctuality' && a.status === 'verified');
    const sickRecorded = attendance.some((a) => a.kind === 'sickness' && a.status !== 'pending');
    const open = tasks.open.find((r) => String(r.id) === id);
    const done = tasks.completed.find((r) => String(r.id) === id);
    return {
      id,
      name,
      inactive,
      active: s.active,
      compliant: s.compliant,
      overdueRecords: s.overdueCompliance,
      starters30d: s.recentJoiners,
      leavers30d: s.recentLeavers,
      turnover12mPct: s.turnover === null ? null : Number(s.turnover.toFixed(1)),
      openTasks: id === 'field' || inactive ? null : (open?.outstanding ?? 0),
      overdueTasks: id === 'field' || inactive ? null : (open?.overdue ?? 0),
      publishedShifts: current.length || null,
      plannedHours: current.length ? hours(current.reduce((n, r) => n + plannedMinutes(r), 0)) : null,
      approvedHours: approved.length ? hours(approved.reduce((n, v) => n + v, 0)) : null,
      awaitingReview: current.length ? current.length - approved.length : null,
      previousApprovedHours:
        last.length && !last.includes(null) ? hours(last.reduce<number>((n, v) => n + (v ?? 0), 0)) : null,
      completedTasks: id === 'field' ? null : (done?.finished ?? 0),
      onTimeTasks: done?.on_time ?? null,
      lateShifts: lateRecorded ? totals.lateShifts : null,
      lateMinutes: lateRecorded ? totals.lateMinutes : null,
      paidSickDays: sickRecorded ? totals.paid : null,
      unpaidSickDays: sickRecorded ? totals.unpaid : null,
      pendingAttendance: attendance.length ? totals.pending : null,
    };
  });
  return {
    weeks,
    options,
    report: { asOf: overview.today, weekStart: start, weekEnd: end, previousWeekStart: previous, rows },
  };
}

export type StoreRow = NonNullable<Awaited<ReturnType<typeof storeReport>>>['report']['rows'][number];
export const groups = [
  {
    title: 'People and tasks today',
    columns: {
      active: 'Active',
      compliant: 'Fully compliant',
      overdueRecords: 'Overdue records',
      openTasks: 'Open tasks',
      overdueTasks: 'Overdue tasks',
    },
  },
  {
    title: 'Staff changes today',
    columns: {
      starters30d: 'Starts · 30 days',
      leavers30d: 'Leavers · 30 days',
      turnover12mPct: 'Turnover · 12 months (%)',
    },
  },
  {
    title: 'Published shifts',
    columns: {
      publishedShifts: 'Shifts',
      plannedHours: 'Planned h',
      approvedHours: 'Approved h',
      awaitingReview: 'To review',
      previousApprovedHours: 'Previous week h',
    },
  },
  {
    title: 'Attendance records',
    columns: {
      lateShifts: 'Late shifts',
      lateMinutes: 'Minutes late',
      paidSickDays: 'Paid sick days',
      unpaidSickDays: 'Unpaid sick days',
      pendingAttendance: 'Pending',
    },
  },
  { title: 'Task completions by due date', columns: { completedTasks: 'Completed', onTimeTasks: 'On time' } },
] as const satisfies readonly { title: string; columns: Partial<Record<keyof StoreRow, string>> }[];

export function reportCsv(report: NonNullable<Awaited<ReturnType<typeof storeReport>>>['report']) {
  const columns = groups.flatMap((g) => Object.entries(g.columns));
  const headers = [
    'As of',
    'Week start',
    'Week end',
    'Previous week start',
    'Location ID',
    'Location',
    'Inactive',
    ...columns.map(([, label]) => label),
  ];
  const lines = report.rows.map((r) => [
    report.asOf,
    report.weekStart,
    report.weekEnd,
    report.previousWeekStart,
    r.id,
    r.name,
    r.inactive,
    ...columns.map(([key]) => r[key as keyof StoreRow]),
  ]);
  return (
    '\uFEFF' +
    [headers, ...lines]
      .map((row) =>
        row
          .map((cell) => {
            const value = String(cell ?? '').replace(/[\x00-\x1f]/g, ' ');
            return '"' + (/^\s*[=+@-]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"';
          })
          .join(','),
      )
      .join('\r\n')
  );
}
