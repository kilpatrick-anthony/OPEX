import { attendanceTotals, type AttendanceEntry } from './hrAttendance';
import { coreChecklist, type RecordKind, type RecordStatus } from './hrTypes';
import { employedDuringWeek, lastCompletedWeek, type WorkforceInput } from './hrWorkforceInputs';

export type WorkforceRecord = { person_id: number; kind: RecordKind; title: string; status: RecordStatus; due_date: string | null };

const label = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const levelOne = label('Food Safety & HACCP Level 1');

export function relevantWorkforceRecord(record: WorkforceRecord) {
  return ['requirement', 'training', 'permit'].includes(record.kind) &&
    !(record.kind === 'training' && label(record.title) === levelOne);
}

export function currentWorkforceRecord(record: WorkforceRecord, today: string) {
  return record.status === 'exempt' ||
    (record.status === 'complete' && (record.kind === 'requirement' ||
      (!!record.due_date && record.due_date >= today)));
}

export function fullyCompliant(records: WorkforceRecord[], today: string) {
  const relevant = records.filter(relevantWorkforceRecord);
  const required = coreChecklist.filter(([kind, title]) => !(kind === 'training' && label(title) === levelOne));
  return required.every(([kind, title]) => relevant.some(record =>
    record.kind === kind && label(record.title) === label(title) && currentWorkforceRecord(record, today))) &&
    relevant.every(record => currentWorkforceRecord(record, today));
}

export type WorkforcePerson = {
  id: number;
  store_id: number | null;
  start_date: string | null;
  archived_date: string | null;
  confirmed_last_day: string | null;
  planned_last_day: string | null;
  overdue_compliance: number;
};

function shiftDays(date: string, days: number) {
  const shifted = new Date(date + 'T00:00:00Z');
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

function previousYear(date: string) {
  const year = Number(date.slice(0, 4)) - 1;
  const monthDay = date.slice(4);
  const candidate = new Date(year + monthDay + 'T00:00:00Z');
  return candidate.toISOString().slice(0, 10) === year + monthDay
    ? year + monthDay : year + '-02-28';
}

export function workforceSummary(people: WorkforcePerson[], today: string, data: {
  attendance: AttendanceEntry[];
  records: WorkforceRecord[];
  inputs: WorkforceInput[];
}) {
  const openingDate = previousYear(today);
  const recentDate = shiftDays(today, -30);
  const upcomingDate = shiftDays(today, 30);
  const active = people.filter((person) => !person.archived_date &&
    (!person.start_date || person.start_date <= today));
  const recentJoiners = people.filter((person) => person.start_date &&
    person.start_date > recentDate && person.start_date <= today).length;
  const recentLeavers = people.filter((person) => person.confirmed_last_day &&
    person.confirmed_last_day > recentDate && person.confirmed_last_day <= today).length;
  const annualLeavers = people.filter((person) => person.confirmed_last_day &&
    person.confirmed_last_day > openingDate && person.confirmed_last_day <= today).length;
  const upcomingStarters = people.filter((person) => !person.archived_date &&
    person.start_date && person.start_date > today && person.start_date <= upcomingDate).length;
  const upcomingLeavers = active.filter((person) => person.planned_last_day &&
    person.planned_last_day >= today && person.planned_last_day <= upcomingDate).length;
  const overdueLeaverPlans = active.filter((person) => person.planned_last_day &&
    person.planned_last_day < today).length;
  const relevantHistory = people.filter((person) =>
    (!person.confirmed_last_day || person.confirmed_last_day > openingDate) &&
    (!person.archived_date || person.archived_date > openingDate || !!person.confirmed_last_day));
  const incompleteHistory = relevantHistory.some((person) =>
    !person.start_date ||
    (!!person.archived_date && !person.confirmed_last_day) ||
    (!!person.confirmed_last_day && person.confirmed_last_day < person.start_date));
  const openingHeadcount = relevantHistory.filter((person) =>
    person.start_date && person.start_date <= openingDate).length;
  const averageHeadcount = (openingHeadcount + active.length) / 2;

  const { weekStart, weekEnd } = lastCompletedWeek(today);
  const ids = new Set(people.map(person => person.id));
  const attendance = data.attendance.filter(row => ids.has(row.person_id));
  const weekly = attendance.filter(row => row.work_date >= weekStart && row.work_date <= weekEnd);
  const annual = attendance.filter(row => row.work_date.startsWith(today.slice(0, 4)));
  const weeklyTotals = attendanceTotals(weekly);
  const annualTotals = attendanceTotals(annual);
  const scheduled = new Map(data.inputs.filter(row => row.week_start === weekStart && row.roster_hours !== null)
    .map(row => [row.person_id, Number(row.roster_hours)]));
  const weekPeople = people.filter(person => employedDuringWeek(person, weekStart, weekEnd) ||
    weekly.some(row => row.person_id === person.id));
  const rosterCovered = weekPeople.filter(person => scheduled.has(person.id)).length;
  const rosterHours = weekPeople.reduce((sum, person) => sum + (scheduled.get(person.id) ?? 0), 0);
  const sicknessByPerson = new Map<number, number>();
  for (const row of weekly) {
    if (row.kind === 'sickness' && (row.status === 'paid' || row.status === 'unpaid')) {
      sicknessByPerson.set(row.person_id, (sicknessByPerson.get(row.person_id) ?? 0) + Number(row.scheduled_hours));
    }
  }
  const absenceRate = rosterCovered === weekPeople.length && rosterHours > 0 &&
    !weekly.some(row => row.status === 'pending' && row.kind === 'sickness') &&
    weekPeople.every(person => Math.round((sicknessByPerson.get(person.id) ?? 0) * 100) <= Math.round((scheduled.get(person.id) ?? 0) * 100))
    ? weeklyTotals.sickHours / rosterHours * 100 : null;
  const records = new Map<number, WorkforceRecord[]>();
  for (const record of data.records) {
    const group = records.get(record.person_id) ?? [];
    group.push(record);
    records.set(record.person_id, group);
  }
  const compliant = active.filter(person => fullyCompliant(records.get(person.id) ?? [], today)).length;
  const knownTenure = active.filter(person => person.start_date !== null);
  const averageTenureDays = knownTenure.length
    ? knownTenure.reduce((sum, person) => sum + (Date.parse(today) - Date.parse(person.start_date!)) / 86_400_000, 0) / knownTenure.length
    : null;
  // A single common payroll cutoff makes the holiday totals comparable across stores.
  const holidays = new Map(data.inputs.filter(row => row.week_start === weekStart && row.holiday_accrued !== null && row.holiday_remaining !== null)
    .map(row => [row.person_id, row]));
  const holidayPeople = active.filter(person => holidays.has(person.id));
  const holidayAccrued = holidayPeople.reduce((sum, person) => sum + Number(holidays.get(person.id)!.holiday_accrued), 0);
  const holidayRemaining = holidayPeople.reduce((sum, person) => sum + Number(holidays.get(person.id)!.holiday_remaining), 0);

  return {
    weeklyTotals, annualTotals, rosterCovered, rosterExpected: weekPeople.length, absenceRate,
    compliant, averageTenureDays, tenureCovered: knownTenure.length,
    holidayCovered: holidayPeople.length, holidayAccrued, holidayRemaining,
    active: active.length,
    recentJoiners,
    recentLeavers,
    annualLeavers,
    upcomingStarters,
    upcomingLeavers,
    overdueLeaverPlans,
    overdueCompliance: active.reduce((sum, person) => sum + person.overdue_compliance, 0),
    turnover: !incompleteHistory && averageHeadcount > 0
      ? annualLeavers / averageHeadcount * 100 : null,
    incompleteHistory,
  };
}

export type WorkforceSummary = ReturnType<typeof workforceSummary>;
