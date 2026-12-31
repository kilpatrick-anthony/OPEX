import {getModules} from '@/lib/companyServer';
import 'server-only';
import { createHash } from 'node:crypto';
import { scope } from '@/lib/companyServer';
import { attendanceDatabase } from '@/lib/hrAttendanceDb';
import { rosterDatabase, type Shift } from '@/lib/hrRosterDb';
import { paidMinutes } from '@/lib/shiftReview';
import { attendancePeriods, statutorySickPay, sickLeaveDays } from '@/lib/hrAttendance';
import type { HrActor } from '@/lib/hrAccess';
import { formId, isDate } from '@/lib/peopleDevelopmentDb';

export const labels = {
  day: 'Public holiday · normal day',
  fifth: 'Public holiday · day off',
  average: 'Public holiday · variable daily',
  weekly: 'Public holiday · variable weekly',
  leave: 'Annual leave',
  extra: 'Additional pay',
  expense: 'Reimbursement',
};
type Kind = keyof typeof labels;
export function cents(value: string) {
  return /^\d{1,7}(\.\d{1,2})?$/.test(value) && Number(value) > 0 ? Math.round(Number(value) * 100) : 0;
}
export function lineValue(kind: Kind, base: number, units: number, cap: number) {
  if (!base) return 0;
  switch (kind) {
    case 'day':
    case 'extra':
    case 'expense':
      return base;
    case 'fifth':
      return Math.min(cap, Math.round(base / 5));
    case 'weekly':
      return Math.min(cap, Math.round(base / 65));
    case 'average':
      return units > 0 && units <= 9100 && units % 100 === 0 ? Math.round((base * 100) / units) : 0;
    case 'leave':
      return units > 0 && units <= 2400 ? Math.round((units * base) / 100) : 0;
  }
}
export const money = (n: number) => '€' + (n / 100).toFixed(2);
export function period(raw: string, ids: string) {
  const stores = [...new Set(ids.split(',').map(formId))];
  if (!isDate(raw) || !stores.length || stores.includes(null)) return null;
  return { ...attendancePeriods(raw), stores: stores as number[] };
}
export type Period = NonNullable<ReturnType<typeof period>>;
let ready: Promise<unknown> | undefined;
export async function payDatabase() {
  const sql = await rosterDatabase();
  await attendanceDatabase();
  ready ??= sql
    .transaction([
      sql`SELECT pg_advisory_xact_lock(56431972)`,
      sql`CREATE TABLE IF NOT EXISTS hr_pay_runs(
        id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, scope text NOT NULL, week_start date NOT NULL,
        stores int[] NOT NULL, company text NOT NULL, report jsonb NOT NULL,
        status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','returned','approved','reversed')),
        submitted_by int NOT NULL REFERENCES users(id), submitted_at timestamptz NOT NULL DEFAULT now(),
        reviewed_by int REFERENCES users(id), reviewed_at timestamptz, reason text,
        reversed_by int REFERENCES users(id), reversed_at timestamptz)`,
      sql`CREATE INDEX IF NOT EXISTS hr_pay_weeks ON hr_pay_runs(scope,week_start)`,
      sql`CREATE TABLE IF NOT EXISTS hr_pay_slips(
        id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, run_id int NOT NULL REFERENCES hr_pay_runs(id),
        person_id int NOT NULL REFERENCES hr_people(id), contents bytea NOT NULL,
        posted_by int NOT NULL REFERENCES users(id), posted_at timestamptz NOT NULL DEFAULT now(),
        withdrawn_by int REFERENCES users(id), withdrawn_at timestamptz)`,
      sql`CREATE UNIQUE INDEX IF NOT EXISTS hr_pay_slip_active ON hr_pay_slips(run_id,person_id) WHERE withdrawn_at IS NULL`,
      sql`CREATE TABLE IF NOT EXISTS hr_pay_items(
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,scope text NOT NULL,store_id int REFERENCES stores(id),
 person_id int REFERENCES hr_people(id),day date NOT NULL,kind text NOT NULL,base bigint NOT NULL,units integer NOT NULL,
 cap bigint NOT NULL,amount bigint NOT NULL,reference text NOT NULL,request_id integer,created_by int REFERENCES users(id),
 created_at timestamptz DEFAULT now(),voided_by int REFERENCES users(id),voided_at timestamptz)`,
      sql`CREATE UNIQUE INDEX IF NOT EXISTS hr_pay_request ON hr_pay_items(scope,request_id) WHERE voided_at IS NULL`,
      sql`CREATE UNIQUE INDEX IF NOT EXISTS hr_pay_reference ON hr_pay_items(scope,person_id,day,lower(reference)) WHERE voided_at IS NULL`,
      sql`CREATE UNIQUE INDEX IF NOT EXISTS hr_pay_public ON hr_pay_items(scope,person_id,day) WHERE voided_at IS NULL AND kind IN ('day','fifth','average','weekly')`,
    ])
    .catch((e) => {
      ready = undefined;
      throw e;
    });
  await ready;
  return sql;
}
export async function saveItem(actor: HrActor, range: Period, data: FormData) {
  if (!actor.isDirector) return false;
  const get = (k: string) => String(data.get(k) ?? '').trim();
  const sql = await payDatabase();
  const { stores, weekStart, weekEnd } = range;
  const lock = sql`SELECT pg_advisory_xact_lock(56431972,1)`;
  const editable = sql`NOT EXISTS(SELECT 1 FROM hr_pay_runs WHERE scope=${scope} AND week_start=${weekStart}
    AND stores && ${stores}::int[] AND status IN ('pending','approved'))`;
  if (get('void')) {
    const [, rows] = await sql.transaction([
      lock,
      sql`UPDATE hr_pay_items SET voided_by=${actor.id},voided_at=now()
 WHERE scope=${scope} AND id=${formId(get('void'))} AND store_id=ANY(${stores}::int[])
 AND day BETWEEN ${weekStart} AND ${weekEnd} AND voided_at IS NULL AND ${editable} RETURNING id`,
    ]);
    return rows.length === 1;
  }
  const person = formId(get('person')),
    store = formId(get('store')),
    day = get('day'),
    kind = get('kind') as Kind;
  const reference = get('reference').replace(/\s+/g, ' ');
  if (
    !person ||
    !store ||
    !stores.includes(store) ||
    !isDate(day) ||
    day < weekStart ||
    day > weekEnd ||
    !Object.prototype.hasOwnProperty.call(labels, kind) ||
    !reference ||
    reference.length > 100 ||
    !data.has('confirmed')
  )
    return false;
  const request = formId(get('request'));
  if (request && (kind !== 'expense' || !(await getModules()).enabled.includes('opex'))) return false;
  const base = cents(get('base')),
    units = cents(get('units')),
    cap = cents(get('cap'));
  const amount = lineValue(kind, base, units, cap);
  if (!amount || units > 24000) return false;
  const [, rows] = await sql.transaction([
    lock,
    sql`INSERT INTO hr_pay_items(scope,store_id,person_id,day,kind,base,units,cap,amount,reference,request_id,created_by)
 SELECT ${scope},s.id,p.id,${day}::date,${kind},${base},${units},${cap},${amount},${reference},${request},${actor.id}
 FROM hr_people p JOIN stores s ON s.id=${store} AND s.isactive
 WHERE (${request}::int IS NULL OR EXISTS (SELECT 1 FROM requests x WHERE x.id=${request} AND x.storeid=s.id
   AND x.status='approved' AND coalesce(x.reimbursable,true) AND round(x.amount::numeric*100)=${amount}
   AND x.createdat>=${weekStart}::date AND x.createdat<${weekEnd}::date+1))
 AND ${editable} AND p.id=${person} AND (p.start_date IS NULL OR p.start_date<=${day}::date)
 AND ((p.archived_at IS NULL AND p.store_id=s.id) OR EXISTS(SELECT 1 FROM hr_roster_shifts r
 WHERE r.scope=${scope} AND r.store_id=s.id AND r.person_id=p.id AND r.cancelled_at IS NULL
 AND (r.starts AT TIME ZONE 'Europe/Dublin')::date BETWEEN ${weekStart} AND ${weekEnd}))
 ON CONFLICT DO NOTHING RETURNING id`,
  ]);
  return rows.length === 1;
}
type Item = {
  stale: boolean;
  id: number;
  person_id: number;
  day: string;
  kind: Kind;
  amount: number;
  units: number;
  base: number;
  cap: number;
  reference: string;
  store_id: number;
};
type Sick = {
  person_id: number;
  work_date: string;
  employer: string;
  location: string;
  status: string;
  sick_pay: string | null;
  normal_daily_pay: string | null;
  certified: boolean;
  used: number;
};
type Person = { id: number; name: string; store_id: number; store: string };
export function summarise(p: Person, shifts: Shift[], items: Item[], sickness: Sick[]) {
  let minutes = 0,
    worked = 0,
    leave = 0,
    leaveUnits = 0,
    holiday = 0,
    sick = 0,
    extra = 0,
    expenses = 0;
  const issues: string[] = [],
    notes: string[] = [];
  for (const s of shifts) {
    const paid = paidMinutes(s);
    if (paid === null) {
      issues.push(`${s.day} · Shift #${s.id} needs approval or cancellation`);
      continue;
    }
    minutes += paid;
    if (!s.rate_cents) {
      issues.push(`${s.day} · Missing rate on #${s.id}`);
      continue;
    }
    worked += Math.round((paid * s.rate_cents) / 60);
    notes.push(`${s.day} · ${s.store} · ${paid} min × ${money(s.rate_cents)}/h`);
  }
  for (const i of items) {
    if (i.stale) {
      issues.push(`${i.day} · ${i.reference} changed in OPEX. Remove and review.`);
      continue;
    }
    const amount = Number(i.amount);
    if (i.kind === 'expense') expenses += amount;
    else if (i.kind === 'extra') extra += amount;
    else if (i.kind === 'leave') {
      leave += amount;
      leaveUnits += i.units;
    } else holiday += amount;
    const detail = i.kind === 'leave' ? ` · ${i.units / 100}h × ${money(i.base)}/h` : '';
    notes.push(`${i.day} · ${labels[i.kind]}${detail} · ${money(amount)} · ${i.reference}`);
  }
  for (const s of sickness) {
    if (s.status === 'unpaid') continue;
    const expected = statutorySickPay(Number(s.normal_daily_pay));
    if (
      s.status !== 'paid' ||
      !s.certified ||
      s.sick_pay === null ||
      expected <= 0 ||
      Number(s.sick_pay) !== expected ||
      s.used > sickLeaveDays ||
      sickness.filter((other) => other.work_date === s.work_date && other.status !== 'unpaid').length > 1 ||
      shifts.some((shift) => shift.day === s.work_date && shift.approved_at)
    ) {
      issues.push(`${s.work_date} · Review illness entry, attendance and entitlement`);
      continue;
    }
    sick += Math.round(expected * 100);
    notes.push(`${s.work_date} · Sick pay ${money(Math.round(expected * 100))}`);
  }
  return {
    ...p,
    minutes,
    worked,
    leave,
    leaveUnits,
    holiday,
    sick,
    extra,
    expenses,
    gross: worked + leave + holiday + sick + extra,
    issues,
    notes,
    items,
    sickness,
  };
}
export async function prepare(actor: HrActor, range: Period) {
  if (!actor.isDirector) return null;
  const sql = await payDatabase();
  const { weekStart, weekEnd, stores } = range;
  const expenseModule = (await getModules()).enabled.includes('opex');
  const [locations, people, shifts, items, sickness, expenses] = await sql.transaction(
    [
      sql`SELECT id,name FROM stores WHERE id=ANY(${stores}::int[]) AND isactive ORDER BY name,id`,
      sql`SELECT p.id,p.name,p.store_id,s.name AS store FROM hr_people p LEFT JOIN stores s ON s.id=p.store_id
 WHERE (p.store_id=ANY(${stores}::int[]) AND p.archived_at IS NULL AND (p.start_date IS NULL OR p.start_date<=${weekEnd}))
 OR EXISTS(SELECT 1 FROM hr_roster_shifts r WHERE r.scope=${scope} AND r.person_id=p.id AND r.cancelled_at IS NULL
 AND r.store_id=ANY(${stores}::int[]) AND (r.starts AT TIME ZONE 'Europe/Dublin')::date BETWEEN ${weekStart} AND ${weekEnd})
 OR EXISTS(SELECT 1 FROM hr_pay_items i WHERE i.scope=${scope} AND i.person_id=p.id AND i.voided_at IS NULL
 AND i.store_id=ANY(${stores}::int[]) AND i.day BETWEEN ${weekStart} AND ${weekEnd})
 OR (p.store_id=ANY(${stores}::int[]) AND EXISTS(SELECT 1 FROM hr_attendance a WHERE a.person_id=p.id AND a.kind='sickness'
 AND a.voided_at IS NULL AND a.work_date BETWEEN ${weekStart} AND ${weekEnd})) ORDER BY p.name,p.id`,
      sql`SELECT r.id,r.person_id,r.clock_in,r.clock_out,r.unpaid,r.approved_at,r.rate_cents,s.name AS store,
 (r.starts AT TIME ZONE 'Europe/Dublin')::date::text AS day FROM hr_roster_shifts r JOIN stores s ON s.id=r.store_id
 WHERE r.scope=${scope} AND r.store_id=ANY(${stores}::int[]) AND r.cancelled_at IS NULL
 AND (r.starts AT TIME ZONE 'Europe/Dublin')::date BETWEEN ${weekStart} AND ${weekEnd} ORDER BY r.starts,r.id`,
      sql`SELECT id,person_id,day::text,kind,amount,units,base,cap,reference,store_id,
 (request_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM requests x WHERE x.id=i.request_id AND x.storeid=i.store_id
 AND x.status='approved' AND coalesce(x.reimbursable,true) AND round(x.amount::numeric*100)=i.amount)) AS stale
 FROM hr_pay_items i WHERE scope=${scope}
 AND voided_at IS NULL AND store_id=ANY(${stores}::int[]) AND day BETWEEN ${weekStart} AND ${weekEnd} ORDER BY day,id`,
      sql`SELECT a.person_id,a.work_date::text,a.status,a.sick_pay,a.certified,a.employer,a.location,a.normal_daily_pay,
 (SELECT count(*)::int FROM hr_attendance b WHERE b.person_id=a.person_id AND b.kind='sickness' AND b.status='paid'
 AND b.employer=a.employer AND b.voided_at IS NULL AND b.work_date BETWEEN date_trunc('year',a.work_date)::date AND a.work_date) AS used
 FROM hr_attendance a JOIN hr_people p ON p.id=a.person_id WHERE p.store_id=ANY(${stores}::int[]) AND a.kind='sickness'
 AND a.voided_at IS NULL AND a.work_date BETWEEN ${weekStart} AND ${weekEnd} ORDER BY a.work_date,a.id`,
      sql`SELECT r.id,r.storeid,r.createdat::date::text AS day,r.amount,coalesce(r.submittername,u.name) AS name,s.name AS store FROM requests r JOIN users u ON u.id=r.userid
 JOIN stores s ON s.id=r.storeid WHERE ${expenseModule} AND r.storeid=ANY(${stores}::int[]) AND r.status='approved' AND coalesce(r.reimbursable,true)
 AND NOT EXISTS(SELECT 1 FROM hr_pay_items i WHERE i.scope=${scope} AND i.request_id=r.id AND i.voided_at IS NULL)
 AND r.createdat>=${weekStart}::date AND r.createdat<${weekEnd}::date+1 ORDER BY r.id`,
    ],
    { isolationLevel: 'RepeatableRead' },
  );
  if (locations.length !== stores.length) return null;
  const rows = (people as Person[]).map((p) =>
    summarise(
      p,
      shifts.filter((r) => r.person_id === p.id) as Shift[],
      items.filter((r) => r.person_id === p.id) as Item[],
      sickness.filter((r) => r.person_id === p.id) as Sick[],
    ),
  );
  const revision = createHash('sha256')
    .update(JSON.stringify([scope, weekStart, locations, rows, expenses]))
    .digest('hex');
  return {
    locations,
    rows,
    expenses,
    revision,
    weekStart,
    weekEnd,
    blocked: !rows.length || rows.some((r) => r.issues.length),
  };
}
export type PayWeek = NonNullable<Awaited<ReturnType<typeof prepare>>>;
