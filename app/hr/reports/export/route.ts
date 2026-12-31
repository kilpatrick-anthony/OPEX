import { getHrActor } from '@/lib/hrAccess';
import { reportCsv, storeReport } from '@/lib/storeReport';

export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  const actor = await getHrActor();
  if (!actor || (!actor.isDirector && !actor.stores.length)) return new Response(null, { status: 403 });
  const q = new URL(request.url).searchParams;
  const format = q.get('format');
  if (format !== 'csv' && format !== 'json') return new Response(null, { status: 400 });
  const data = await storeReport(actor, q.get('week') ?? undefined, q.get('store') ?? undefined);
  if (!data) return new Response(null, { status: 404 });
  const { report } = data;
  return new Response(format === 'csv' ? reportCsv(report) : JSON.stringify(report), {
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Type': format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="store-report-${report.weekStart}.${format}"`,
    },
  });
}
