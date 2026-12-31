import { getHrActor } from '@/lib/hrAccess';
import { policy } from '@/lib/rosterRules';
import { publicKey, register } from '@/lib/rosterPush';
import { rosterDatabase } from '@/lib/hrRosterDb';
import { scope } from '@/lib/companyServer';

export async function POST(request: Request) {
  const actor = await getHrActor();
  if (!actor?.personId || request.headers.get('x-roster-device') !== '1')
    return new Response(null, { status: 403 });
  try {
    const { action, endpoint, keys } = await request.json();
    if (action === 'disable' && (await register(actor, endpoint))) return Response.json({ enabled: false });
    if (!(await policy()).alerts) return new Response(null, { status: 403 });
    if (action === 'status') {
      const sql = await rosterDatabase();
      const rows = endpoint
        ? await sql`SELECT 1 FROM hr_push_devices WHERE scope=${scope} AND user_id=${actor.id} AND endpoint=${endpoint}`
        : [];
      return Response.json({ enabled: !!rows.length, publicKey: await publicKey() });
    }
    if (action === 'enable' && keys && (await register(actor, endpoint, keys)))
      return Response.json({ enabled: true });
  } catch {
    return new Response(null, { status: 400 });
  }
  return new Response(null, { status: 400 });
}
