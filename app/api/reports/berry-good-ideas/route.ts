import { sendBusinessIdeaMail } from '@/lib/businessIdeaMail';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ error: 'Unauthorised' }, { status: 401 });
  }
  try {
    const result = await sendBusinessIdeaMail();
    return Response.json(result, { status: result.failed ? 502 : 200 });
  } catch {
    return Response.json({ error: 'Could not deliver Berry Good Ideas notifications.' }, { status: 503 });
  }
}
