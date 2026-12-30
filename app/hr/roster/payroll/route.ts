import { getHrActor } from '@/lib/hrAccess';
import { attendancePeriods } from '@/lib/hrAttendance';
import { rosterWeek } from '@/lib/hrRosterDb';
import { paidMinutes } from '@/lib/shiftReview';
import { formId, isDate } from '@/lib/peopleDevelopmentDb';

export const dynamic = 'force-dynamic';

function csvText(value: string) {
  const clean = value.replace(/[\r\n\t]/g, ' ');
  const safe = /^\s*[=+@-]/.test(clean) ? "'" + clean : clean;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export async function GET(request: Request) {
  const actor = await getHrActor();
  if (!actor?.isDirector) return new Response(null, { status: 403 });
  const params = new URL(request.url).searchParams;
  const store = formId(params.get('store'));
  const day = params.get('date') ?? '';
  if (!store || !isDate(day)) return new Response(null, { status: 400 });
  const { weekStart, weekEnd } = attendancePeriods(day);
  const model = await rosterWeek(actor, store, weekStart, weekEnd);
  if (model.store?.id !== store) return new Response(null, { status: 404 });
  const lines = [
    'Employee ID,Employee,Store,Work date,Shift ID,Approved minutes,Approved hours,Rate EUR,Gross EUR',
  ];
  for (const shift of model.shifts) {
    const minutes = paidMinutes(shift);
    if (minutes === null) continue;
    const rate = shift.rate_cents;
    lines.push(
      [
        shift.person_id,
        csvText(shift.name),
        csvText(shift.store),
        shift.day,
        shift.id,
        minutes,
        (minutes / 60).toFixed(4),
        rate ? (rate / 100).toFixed(2) : '',
        rate ? (Math.round((minutes * rate) / 60) / 100).toFixed(2) : '',
      ].join(','),
    );
  }
  return new Response('\uFEFF' + lines.join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Content-Disposition': `attachment; filename="approved-hours-${store}-${weekStart}.csv"`,
    },
  });
}
