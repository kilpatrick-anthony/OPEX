import { pdfReport, csvReport } from '@/lib/payWeekReport';
import { getCompany } from '@/lib/companyServer';
import { getHrActor } from '@/lib/hrAccess';
import { period, prepare } from '@/lib/payWeek';

import { runDetails } from '@/lib/payRuns';
import { formId } from '@/lib/peopleDevelopmentDb';

export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  const actor = await getHrActor();
  if (!actor?.isDirector) return new Response(null, { status: 403 });
  const q = new URL(request.url).searchParams;
  const range = period(q.get('date') ?? '', q.get('stores') ?? '');
  const format = q.get('format');
  const id = formId(q.get('run') ?? '');
  const run = id ? await runDetails(actor, id) : null;
  if (q.has('run') && run?.status !== 'approved') return new Response(null, { status: 404 });
  if ((!run && (!range || q.get('checked') !== 'on')) || (format !== 'pdf' && format !== 'csv'))
    return new Response(null, { status: 400 });
  const report = run?.report ?? (await prepare(actor, range!));
  if (!report || report.blocked || (!run && report.revision !== q.get('revision')))
    return new Response('Payroll data changed. Refresh the payroll page and review the totals again.', {
      status: 409,
    });
  const body =
    format === 'pdf'
      ? new Uint8Array(
          await pdfReport(report, run?.company ?? (await getCompany()).company.name + ' - Draft'),
        )
      : csvReport(report);
  return new Response(body, {
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Type': format === 'pdf' ? 'application/pdf' : 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="payroll-${report.weekStart}-${run?.id ?? 'draft'}.${format}"`,
    },
  });
}
