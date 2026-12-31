import { getHrActor } from '@/lib/hrAccess';
import { liveTeam } from '@/lib/rosterPlanning';
import { formId } from '@/lib/peopleDevelopmentDb';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const actor = await getHrActor();
  const store = formId(new URL(request.url).searchParams.get('store'));
  const rows = actor && store ? await liveTeam(actor, store) : null;
  if (!rows) return new Response(null, { status: 403 });
  return Response.json(rows, { headers: { 'Cache-Control': 'private, no-store' } });
}
