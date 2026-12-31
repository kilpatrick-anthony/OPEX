import 'server-only';
import type { HrActor } from '@/lib/hrAccess';
import { scope } from '@/lib/companyServer';
import { rosterDatabase } from '@/lib/hrRosterDb';
import { isDate } from '@/lib/peopleDevelopmentDb';
import { offset } from '@/lib/rosterPlanning';
import { dublinDate } from '@/lib/hrTypes';

export async function saveLimits(actor: HrActor, store: number, person: number, data: FormData) {
  if (!actor.isDirector) return false;
  const hours = String(data.get('hours') ?? '').trim();
  const adult = String(data.get('adult') ?? '');
  if (adult && !isDate(adult)) return false;
  if (hours && (!/^\d{1,3}(\.\d{1,2})?$/.test(hours) || Number(hours) <= 0 || Number(hours) > 168))
    return false;
  const sql = await rosterDatabase();
  const rows = await sql`INSERT INTO hr_hour_limits(scope,person_id,weekly_minutes,adult_from,updated_by)
 SELECT ${scope},id,${hours ? Math.round(Number(hours) * 60) : null},${adult || null}::date,${actor.id}
 FROM hr_people WHERE id=${person} AND archived_at IS NULL AND (store_id=${store} OR ${store}=ANY(secondary_store_ids))
 ON CONFLICT(scope,person_id) DO UPDATE SET weekly_minutes=excluded.weekly_minutes,adult_from=excluded.adult_from,
 updated_by=excluded.updated_by RETURNING person_id`;
  return rows.length === 1;
}

export type Work = {
  starts: string;
  ends: string;
  planned_unpaid: number;
  clock_in: string | null;
  clock_out: string | null;
  approved_at: string | null;
  unpaid: number | null;
};
const local = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Dublin',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export function reviewHours(shifts: Work[], week: string, adult: string | null, limit: number | null) {
  const end = offset(week, 7);
  const warnings = new Set<string>();
  let scheduled = 0,
    approved = 0,
    pending = 0;
  for (const actual of [false, true]) {
    const label = actual ? 'Approved' : 'Planned';
    const days = new Map<string, number>();
    let previous: number | undefined;
    let youngWeek = false;
    const intervals = shifts
      .flatMap((s) => {
        const day = dublinDate(new Date(s.starts));
        if (actual && (!s.approved_at || !s.clock_in || !s.clock_out || s.unpaid === null)) {
          if (day >= week && day < end) pending++;
          return [];
        }
        return [
          {
            start: new Date(actual ? s.clock_in! : s.starts),
            finish: new Date(actual ? s.clock_out! : s.ends),
            pause: actual ? s.unpaid! : s.planned_unpaid,
            day,
          },
        ];
      })
      .sort((a, b) => a.start.getTime() - b.start.getTime());
    for (const { start, finish, pause, day } of intervals) {
      const young = !!adult && day < adult;
      const inWeek = day >= week && day < end;
      const rest = young ? 12 : 11;
      if (
        previous !== undefined &&
        (inWeek || (day === end && dublinDate(new Date(previous)) >= week)) &&
        start.getTime() - previous < rest * 3600000
      ) {
        warnings.add(`${label} · ${day} · Check gap under ${rest}h between shifts`);
      }
      previous = finish.getTime();
      if (!inWeek) continue;
      youngWeek ||= young;
      const net = Math.round((finish.getTime() - start.getTime()) / 60000) - pause;
      if (actual) approved += net;
      else scheduled += net;
      days.set(day, (days.get(day) ?? 0) + net);
      if (young && days.get(day)! > 480) warnings.add(`${label} · ${day} · Over 8h for a young worker`);
      if (
        young &&
        (local.format(start) < '06:00' || local.format(finish) > '22:00' || dublinDate(finish) !== day)
      )
        warnings.add(`${label} · ${day} · Review young worker start or finish`);
      const required = (young && net >= 270) || net > 360 ? 30 : net > 270 ? 15 : 0;
      if (pause < required) warnings.add(`${label} · ${day} · Check ${required} min break provision`);
    }
    const total = actual ? approved : scheduled;
    if (total > 2880) warnings.add(`${label} · Over 48h this week. Review the reference-period average.`);
    if (youngWeek && total > 2400) warnings.add(`${label} · Check young worker 40h week`);
    if (days.size > (youngWeek ? 5 : 6)) warnings.add(`${label} · Check weekly rest`);
  }
  return {
    scheduled,
    approved,
    pending,
    warnings: [...warnings],
    plannedExtra: limit === null ? null : Math.max(0, scheduled - limit),
    approvedExtra: limit === null ? null : Math.max(0, approved - limit),
  };
}

export async function hoursForStore(actor: HrActor, store: number, week: string) {
  if (!actor.isDirector && !actor.stores.includes(store)) return [];
  const sql = await rosterDatabase();
  const rows = await sql`SELECT p.name,p.id,l.weekly_minutes,l.adult_from::text,
 jsonb_agg(jsonb_build_object('starts',r.starts,'ends',r.ends,'clock_in',r.clock_in,'clock_out',r.clock_out,
 'approved_at',r.approved_at,'planned_unpaid',r.planned_unpaid,'unpaid',r.unpaid)) AS shifts
 FROM hr_people p JOIN hr_roster_shifts r ON r.person_id=p.id AND r.scope=${scope} AND r.cancelled_at IS NULL
 LEFT JOIN hr_hour_limits l ON l.person_id=p.id AND l.scope=r.scope
 WHERE p.archived_at IS NULL AND (p.store_id=${store} OR ${store}=ANY(p.secondary_store_ids))
 AND (r.starts AT TIME ZONE 'Europe/Dublin')::date BETWEEN ${week}::date-2 AND ${week}::date+7
 GROUP BY p.name,p.id,l.weekly_minutes,l.adult_from
 HAVING bool_or(r.store_id=${store} AND (r.starts AT TIME ZONE 'Europe/Dublin')::date BETWEEN ${week}::date AND ${week}::date+6)
 ORDER BY p.name`;
  return rows.map((r) => ({
    name: r.name,
    id: r.id,
    limit: r.weekly_minutes,
    adult: actor.isDirector ? r.adult_from : null,
    ...reviewHours(r.shifts, week, r.adult_from, r.weekly_minutes),
  }));
}
