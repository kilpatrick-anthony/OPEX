'use server';

import { redirect } from 'next/navigation';
import { getHrActor, getHrPerson } from '@/lib/hrAccess';
import { attendanceDatabase } from '@/lib/hrAttendanceDb';
import { clockMinutes, statutorySickPay } from '@/lib/hrAttendance';
import { dublinDate } from '@/lib/hrTypes';
import { formId, isDate, textField } from '@/lib/peopleDevelopmentDb';

const path = '/hr/attendance';

export async function saveAttendance(form: FormData) {
  const actor = await getHrActor();
  if (!actor?.isDirector) redirect('/hr');
  const id = formId(textField(form, 'entry'));
  const personId = formId(textField(form, 'person'));
  const date = textField(form, 'date');
  const reportDate = textField(form, 'reportDate');
  const resultPath = `${path}?date=${isDate(reportDate) ? reportDate : isDate(date) ? date : dublinDate()}&result=`;
  const employer = textField(form, 'employer').replace(/\s+/g, ' ').toUpperCase();
  const location = textField(form, 'location');
  const source = textField(form, 'source');
  const kind = textField(form, 'kind');
  const status = textField(form, 'status');
  if (!personId || !isDate(date) || date > dublinDate() || !employer || employer.length > 120 || !location || location.length > 120 || !source || source.length > 200) redirect(resultPath + 'invalid');
  const person = await getHrPerson(actor, personId);
  if (!person || (person.start_date && date < person.start_date)) redirect(resultPath + 'invalid');

  let shiftKey = '';
  let scheduledStart: string | null = null;
  let actualStart: string | null = null;
  let lateMinutes: number | null = null;
  let scheduledHours: number | null = null;
  let certified: boolean | null = null;
  let normalDailyPay: number | null = null;
  let sickPay: number | null = null;
  if (kind === 'punctuality') {
    scheduledStart = textField(form, 'scheduledStart');
    actualStart = textField(form, 'actualStart') || null;
    const scheduled = clockMinutes(scheduledStart);
    const actual = actualStart === null ? null : clockMinutes(actualStart);
    if (!['verified', 'excused', 'pending'].includes(status) || scheduled === null || (actualStart !== null && actual === null) || (status === 'verified' && actual === null)) redirect(resultPath + 'invalid');
    // Overnight sign-ins and ambiguous punches need review before entry as verified.
    if (status === 'verified' && actual !== null && Math.abs(actual - scheduled) > 720) redirect(resultPath + 'invalid');
    shiftKey = scheduledStart;
    lateMinutes = status === 'verified' && actual !== null ? Math.max(0, actual - scheduled) : null;
  } else if (kind === 'sickness') {
    scheduledHours = Number(textField(form, 'scheduledHours'));
    certified = form.get('certified') === 'on';
    if (!['paid', 'unpaid', 'pending'].includes(status) || !Number.isFinite(scheduledHours) || scheduledHours <= 0 || scheduledHours > 24 || Math.round(scheduledHours * 100) / 100 !== scheduledHours) redirect(resultPath + 'invalid');
    if (status === 'paid') {
      const pay = textField(form, 'normalDailyPay');
      normalDailyPay = Number(pay);
      if (!certified || form.get('eligible') !== 'on' || !pay || !Number.isFinite(normalDailyPay) || normalDailyPay <= 0 || normalDailyPay > 100000 || Math.round(normalDailyPay * 100) / 100 !== normalDailyPay) redirect(resultPath + 'invalid');
      sickPay = statutorySickPay(normalDailyPay);
    } else if (status === 'unpaid') sickPay = 0;
  } else redirect(resultPath + 'invalid');

  const sql = await attendanceDatabase();
  // Existing key is updated on repeated entry; an explicit edit can correct the date or shift key.
  try {
    if (id) {
      const rows = await sql`WITH saved AS (
        UPDATE hr_attendance SET person_id=${personId},work_date=${date}::date,location=${location},employer=${employer},kind=${kind},shift_key=${shiftKey},status=${status},
          scheduled_start=${scheduledStart},actual_start=${actualStart},late_minutes=${lateMinutes},scheduled_hours=${scheduledHours},certified=${certified},normal_daily_pay=${normalDailyPay},sick_pay=${sickPay},source=${source},updated_by=${actor.id},updated_at=now()
        WHERE id=${id} AND voided_at IS NULL RETURNING *
      ) INSERT INTO hr_attendance_revisions(attendance_id,actor_id,snapshot) SELECT id,${actor.id},to_jsonb(saved) FROM saved RETURNING attendance_id`;
      if (!rows.length) throw new Error('Attendance entry no longer exists');
    } else {
      await sql`WITH saved AS (
        INSERT INTO hr_attendance(person_id,work_date,location,employer,kind,shift_key,status,scheduled_start,actual_start,late_minutes,scheduled_hours,certified,normal_daily_pay,sick_pay,source,updated_by)
        VALUES (${personId},${date}::date,${location},${employer},${kind},${shiftKey},${status},${scheduledStart},${actualStart},${lateMinutes},${scheduledHours},${certified},${normalDailyPay},${sickPay},${source},${actor.id})
        ON CONFLICT(person_id,work_date,employer,kind,shift_key) DO UPDATE SET location=excluded.location,status=excluded.status,actual_start=excluded.actual_start,late_minutes=excluded.late_minutes,scheduled_hours=excluded.scheduled_hours,certified=excluded.certified,normal_daily_pay=excluded.normal_daily_pay,sick_pay=excluded.sick_pay,source=excluded.source,updated_by=excluded.updated_by,updated_at=now(),voided_at=NULL
        RETURNING *
      ) INSERT INTO hr_attendance_revisions(attendance_id,actor_id,snapshot) SELECT id,${actor.id},to_jsonb(saved) FROM saved`;
    }
  } catch (error) {
    console.error('Unable to save HR attendance entry', (error as { code?: string }).code);
    redirect(resultPath + 'error');
  }
  redirect(resultPath + 'saved');
}

export async function voidAttendance(form: FormData) {
  const actor = await getHrActor();
  if (!actor?.isDirector) redirect('/hr');
  const id = formId(textField(form, 'entry'));
  const date = textField(form, 'reportDate');
  if (!id || form.get('confirm') !== 'on') redirect(`${path}?date=${isDate(date) ? date : dublinDate()}&result=invalid`);
  const sql = await attendanceDatabase();
  await sql`WITH saved AS (
    UPDATE hr_attendance SET voided_at=now(),updated_by=${actor.id},updated_at=now() WHERE id=${id} AND voided_at IS NULL RETURNING *
  ) INSERT INTO hr_attendance_revisions(attendance_id,actor_id,snapshot) SELECT id,${actor.id},to_jsonb(saved) FROM saved`;
  redirect(`${path}?date=${isDate(date) ? date : dublinDate()}&result=voided`);
}
