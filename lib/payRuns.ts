import 'server-only';
import { PDFDocument } from 'pdf-lib';
import { scope, getCompany } from '@/lib/companyServer';
import type { HrActor } from '@/lib/hrAccess';
import { payDatabase, period, prepare, type PayWeek, type Period } from '@/lib/payWeek';
import { balanceQuery } from '@/lib/rosterRules';
import { workforceInputsDatabase } from '@/lib/hrWorkforceInputsDb';

export async function submitRun(actor: HrActor, range: Period, revision: string) {
  if (!actor.isDirector) return null;
  const report = await prepare(actor, range);
  if (!report || report.blocked || report.revision !== revision) return null;
  const sql = await payDatabase();
  const { company } = await getCompany();
  const [, rows] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431972,1)`,
    sql`INSERT INTO hr_pay_runs(scope,week_start,stores,company,report,submitted_by)
 SELECT ${scope},${range.weekStart}::date,${range.stores}::int[],${company.name},${JSON.stringify(report)}::jsonb,${actor.id}
 WHERE NOT EXISTS(SELECT 1 FROM hr_pay_runs WHERE scope=${scope} AND week_start=${range.weekStart}
 AND stores && ${range.stores}::int[] AND status IN ('pending','approved')) RETURNING id`,
  ]);
  return rows[0]?.id as number | undefined;
}

export async function history(actor: HrActor) {
  if (!actor.isDirector) return [];
  const sql = await payDatabase();
  return sql`SELECT id,week_start::text,status,company,report->'locations' AS locations,
 (SELECT sum((r->>'gross')::bigint) FROM jsonb_array_elements(report->'rows') r) AS gross
 FROM hr_pay_runs WHERE scope=${scope} ORDER BY status='pending' DESC,week_start DESC,id DESC`;
}
export async function runDetails(actor: HrActor, id: number) {
  if (!actor.isDirector) return null;
  const sql = await payDatabase();
  const [run] = await sql`SELECT r.*,s.name AS submitter,v.name AS reviewer,x.name AS reverser,
 (SELECT jsonb_object_agg(person_id,id) FROM hr_pay_slips WHERE run_id=r.id AND withdrawn_at IS NULL) AS slips
 FROM hr_pay_runs r JOIN users s ON s.id=r.submitted_by LEFT JOIN users v ON v.id=r.reviewed_by
 LEFT JOIN users x ON x.id=r.reversed_by WHERE r.scope=${scope} AND r.id=${id}`;
  return run as
    | {
        id: number;
        report: PayWeek;
        status: 'pending' | 'returned' | 'approved' | 'reversed';
        company: string;
        submitted_by: number;
        submitter: string;
        submitted_at: string;
        reviewer: string | null;
        reviewed_at: string | null;
        reverser: string | null;
        reversed_at: string | null;
        reason: string | null;
        slips: Record<number, number> | null;
      }
    | undefined;
}
export async function reviewRun(actor: HrActor, id: number, action: string, reason: string) {
  const run = await runDetails(actor, id);
  if (!run || !['approve', 'return', 'reverse'].includes(action)) return 'check';
  const reverse = action === 'reverse';
  if (run.status !== (reverse ? 'approved' : 'pending')) return 'check';
  if (action !== 'approve' && (!reason.trim() || reason.length > 500)) return 'reason';
  const sql = await payDatabase();
  const lock = sql`SELECT pg_advisory_xact_lock(56431972,1)`;
  if (action === 'return') {
    const [, rows] = await sql.transaction([
      lock,
      sql`UPDATE hr_pay_runs SET status='returned',reviewed_by=${actor.id},reviewed_at=now(),reason=${reason}
 WHERE scope=${scope} AND id=${id} AND status='pending' RETURNING id`,
    ]);
    return rows.length ? 'returned' : 'check';
  }
  const { report } = run;
  if (!reverse) {
    if (actor.id === run.submitted_by) return 'second';
    const range = period(report.weekStart, report.locations.map((s) => s.id).join(','));
    const current = range && (await prepare(actor, range));
    if (!current || current.blocked || current.revision !== report.revision) return 'stale';
  }
  await workforceInputsDatabase();
  const leave = report.rows.flatMap((row) =>
    row.items
      .filter((i) => i.kind === 'leave')
      .map((i) => ({ person: row.id, item: i.id, day: i.day, units: i.units })),
  );
  const ids = [...new Set(leave.map((i) => i.person))].sort((a, b) => a - b);
  const items = report.rows.flatMap((row) => row.items.map((i) => i.id)).sort((a, b) => a - b);
  const change = reverse
    ? sql`status='reversed',reversed_at=now(),reversed_by=${actor.id},reason=${reason}`
    : sql`status='approved',reviewed_at=now(),reviewed_by=${actor.id}`;
  // Lock in the same order as manual ledger writers. The status change and all postings succeed together.
  const results = await sql.transaction([
    lock,
    ...ids.map((person) => sql`SELECT pg_advisory_xact_lock(56431947,${person}::int)`),
    sql`WITH lines AS (SELECT * FROM jsonb_to_recordset(${JSON.stringify(leave)}::jsonb) AS x(person int,item int,day date,units int)),
 totals AS (SELECT person,min(day) AS first_day,sum(units) AS units FROM lines GROUP BY person),
 balances AS (${balanceQuery(sql, null, null, ids)}),
 changed AS (UPDATE hr_pay_runs SET ${change}
 WHERE scope=${scope} AND id=${id} AND status=${reverse ? 'approved' : 'pending'}
 AND (${reverse} OR ${items}::int[]=ARRAY(SELECT i.id FROM hr_pay_items i
 WHERE i.scope=hr_pay_runs.scope AND i.store_id=ANY(hr_pay_runs.stores)
 AND i.voided_at IS NULL AND i.day BETWEEN hr_pay_runs.week_start AND hr_pay_runs.week_start+6 ORDER BY i.id))
 AND NOT EXISTS(SELECT 1 FROM totals t LEFT JOIN balances b ON b.id=t.person WHERE b.cutoff IS NULL OR t.first_day<=b.cutoff::date
 OR (NOT ${reverse} AND (b.balance IS NULL OR b.balance*100<t.units)))
 AND NOT EXISTS(SELECT 1 FROM lines l JOIN hr_holiday_entries h ON h.person_id=l.person AND h.day=l.day
 WHERE h.scope=${scope} AND h.hours<0 AND h.reference NOT LIKE 'Payroll #% item %' AND NOT ${reverse})
 RETURNING id),
 posted AS (INSERT INTO hr_holiday_entries(scope,person_id,day,reference,hours,created_by)
 SELECT ${scope},person,day,'Payroll #'||changed.id||${reverse ? ' reversal item ' : ' item '}::text||item,
 units*${reverse ? 1 : -1}::int/100.0,${actor.id} FROM changed CROSS JOIN lines)
 SELECT id FROM changed`,
  ]);
  return results.at(-1)?.length ? (reverse ? 'reversed' : 'approved') : 'ledger';
}

export async function publishSlip(actor: HrActor, id: number, person: number, file: File) {
  if (!actor.isDirector || !file?.size || file.size > 2097152) return false;
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!bytes.toString('ascii', 0, 5).startsWith('%PDF-')) return false;
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    if (!doc.isEncrypted && !doc.getPageCount()) return false;
  } catch {
    return false;
  }
  const sql = await payDatabase();
  const rows = await sql`INSERT INTO hr_pay_slips(run_id,person_id,contents,posted_by)
 SELECT id,${person}::int,decode(${bytes.toString('base64')},'base64'),${actor.id} FROM hr_pay_runs
 WHERE scope=${scope} AND id=${id} AND status='approved' AND report->'rows' @> ${JSON.stringify([{ id: person }])}::jsonb
 ON CONFLICT DO NOTHING RETURNING id`;
  return rows.length === 1;
}
export async function withdrawSlip(actor: HrActor, id: number, slip: number) {
  if (!actor.isDirector) return false;
  const sql = await payDatabase();
  const rows =
    await sql`UPDATE hr_pay_slips p SET withdrawn_at=now(),withdrawn_by=${actor.id} FROM hr_pay_runs r
 WHERE r.scope=${scope} AND r.id=${id} AND p.run_id=r.id AND p.id=${slip} AND p.withdrawn_at IS NULL RETURNING p.id`;
  return rows.length === 1;
}
export async function payslips(actor: HrActor, id: number | null = null) {
  if (!actor.personId && !(id && actor.isDirector)) return [];
  const sql = await payDatabase();
  return sql`SELECT p.id,r.company,r.week_start::text,r.report->>'weekEnd' AS ending,
 CASE WHEN ${id}::int IS NOT NULL THEN encode(p.contents,'base64') END AS pdf
 FROM hr_pay_slips p JOIN hr_pay_runs r ON r.id=p.run_id
 WHERE r.scope=${scope} AND r.status='approved' AND p.withdrawn_at IS NULL
 AND (${id}::int IS NULL OR p.id=${id}) AND (p.person_id=${actor.personId} OR ${Boolean(id && actor.isDirector)})
 ORDER BY r.week_start DESC,p.id DESC`;
}
