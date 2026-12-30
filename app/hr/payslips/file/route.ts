import { getHrActor } from '@/lib/hrAccess';
import { formId } from '@/lib/peopleDevelopmentDb';
import { payslips } from '@/lib/payRuns';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  const actor = await getHrActor();
  const id = formId(new URL(request.url).searchParams.get('id') ?? '');
  const [slip] = actor && id ? await payslips(actor, id) : [];
  if (!slip?.pdf) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(Buffer.from(slip.pdf, 'base64')), {
    headers: {
      'Content-Type': 'application/pdf',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `attachment; filename="payslip-${slip.week_start}-${id}.pdf"`,
    },
  });
}
