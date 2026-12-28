'use server';

import { redirect } from 'next/navigation';
import { getHrActor } from '@/lib/hrAccess';
import { attendancePeriods } from '@/lib/hrAttendance';
import { dublinDate } from '@/lib/hrTypes';
import { isDate, textField } from '@/lib/peopleDevelopmentDb';
import { lastCompletedWeek } from '@/lib/hrWorkforceInputs';
import { workforceInputPeople, workforceInputsDatabase } from '@/lib/hrWorkforceInputsDb';

const path = '/hr/workforce-inputs';

function hours(value: string, min: number, max: number) {
  if (!value) return null;
  if (!/^-?\d+(\.\d{1,2})?$/.test(value)) return undefined;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= min && amount <= max ? amount : undefined;
}

export async function saveWorkforceInputs(form: FormData) {
  const actor = await getHrActor();
  if (!actor?.isDirector) redirect('/hr');
  const start = textField(form, 'week');
  const today = dublinDate();
  if (!isDate(start) || start !== attendancePeriods(start).weekStart || start > lastCompletedWeek(today).weekStart) redirect(path + '?result=invalid');
  const result = path + '?week=' + start + '&result=';
  const end = attendancePeriods(start).weekEnd;
  const source = textField(form, 'source');
  if (!source || source.length > 200) redirect(result + 'invalid');
  const people = await workforceInputPeople(start, end);
  const changes = [];
  for (const person of people) {
    const roster = hours(textField(form, 'roster-' + person.id), 0, 168);
    const accrued = hours(textField(form, 'accrued-' + person.id), 0, 999999.99);
    const remaining = hours(textField(form, 'remaining-' + person.id), -999999.99, 999999.99);
    const clearRoster = form.get('clear-roster-' + person.id) === 'on';
    const clearHoliday = form.get('clear-holiday-' + person.id) === 'on';
    if (roster === undefined || accrued === undefined || remaining === undefined ||
        (accrued === null) !== (remaining === null) || (clearRoster && roster !== null) ||
        (clearHoliday && accrued !== null)) redirect(result + 'invalid');
    if (roster !== null || accrued !== null || clearRoster || clearHoliday) {
      changes.push({ person_id: person.id, roster_hours: roster, holiday_accrued: accrued,
        holiday_remaining: remaining, clear_roster: clearRoster, clear_holiday: clearHoliday });
    }
  }
  if (!changes.length) redirect(result + 'empty');
  const sql = await workforceInputsDatabase();
  await sql`WITH incoming AS (
      SELECT * FROM jsonb_to_recordset(${JSON.stringify(changes)}::jsonb) AS x(person_id integer,
        roster_hours numeric, holiday_accrued numeric, holiday_remaining numeric, clear_roster boolean, clear_holiday boolean)
    ), saved AS (
      INSERT INTO hr_workforce_inputs(person_id,week_start,roster_hours,holiday_accrued,holiday_remaining,roster_source,holiday_source,updated_by)
      SELECT person_id,${start}::date,roster_hours,holiday_accrued,holiday_remaining,
        CASE WHEN roster_hours IS NOT NULL THEN ${source} END,
        CASE WHEN holiday_accrued IS NOT NULL THEN ${source} END,${actor.id} FROM incoming
      ON CONFLICT(person_id,week_start) DO UPDATE SET
        roster_hours=CASE WHEN (SELECT clear_roster FROM incoming WHERE person_id=excluded.person_id) THEN NULL
          ELSE coalesce(excluded.roster_hours,hr_workforce_inputs.roster_hours) END,
        roster_source=CASE WHEN (SELECT clear_roster FROM incoming WHERE person_id=excluded.person_id) THEN NULL
          ELSE coalesce(excluded.roster_source,hr_workforce_inputs.roster_source) END,
        holiday_accrued=CASE WHEN (SELECT clear_holiday FROM incoming WHERE person_id=excluded.person_id) THEN NULL
          ELSE coalesce(excluded.holiday_accrued,hr_workforce_inputs.holiday_accrued) END,
        holiday_remaining=CASE WHEN (SELECT clear_holiday FROM incoming WHERE person_id=excluded.person_id) THEN NULL
          ELSE coalesce(excluded.holiday_remaining,hr_workforce_inputs.holiday_remaining) END,
        holiday_source=CASE WHEN (SELECT clear_holiday FROM incoming WHERE person_id=excluded.person_id) THEN NULL
          ELSE coalesce(excluded.holiday_source,hr_workforce_inputs.holiday_source) END,
        updated_by=${actor.id},updated_at=now()
      RETURNING *
    ) INSERT INTO hr_workforce_input_revisions(person_id,week_start,actor_id,snapshot)
      SELECT person_id,week_start,${actor.id},to_jsonb(saved) FROM saved`;
  redirect(result + 'saved');
}
