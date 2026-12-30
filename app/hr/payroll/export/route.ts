import { pdfReport, csvReport } from '@/lib/payWeekReport';
import { getCompany } from '@/lib/companyServer';
import { getHrActor } from '@/lib/hrAccess';
import { period, prepare } from '@/lib/payWeek';

export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  const actor = await getHrActor();
  if (!actor?.isDirector) return new Response(null, { status: 403 });
  const q = new URL(request.url).searchParams;
  const range = period(q.get('date') ?? '', q.get('stores') ?? '');
  const format = q.get('format');
  if (!range || q.get('checked') !== 'on' || (format !== 'pdf' && format !== 'csv'))
    return new Response(null, { status: 400 });
  const report = await prepare(actor, range);
  if (!report || report.blocked || report.revision !== q.get('revision'))
    return new Response('Payroll data changed. Refresh the payroll page and review the totals again.', {
      status: 409,
    });
  const body =
    format === 'pdf'
      ? new Uint8Array(await pdfReport(report, (await getCompany()).company.name))
      : csvReport(report);
  return new Response(body, {
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Type': format === 'pdf' ? 'application/pdf' : 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="payroll-${range.weekStart}.${format}"`,
    },
  });
}
