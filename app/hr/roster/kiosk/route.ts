import { getHrActor } from '@/lib/hrAccess';
import { provision } from '@/lib/storeClock';
import { formId } from '@/lib/peopleDevelopmentDb';
export async function POST(request: Request) {
  const actor = await getHrActor();
  if (!actor || request.headers.get('x-clock') !== '1') return new Response(null, { status: 403 });
  const { store, action } = await request.json();
  const result = await provision(actor, formId(store), action);
  return result
    ? Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
    : new Response(null, { status: 403 });
}
