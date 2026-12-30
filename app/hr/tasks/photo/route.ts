import { getHrActor } from '@/lib/hrAccess';
import { formId } from '@/lib/peopleDevelopmentDb';
import { taskPhoto } from '@/lib/storeTasks';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  const actor = await getHrActor();
  const id = formId(new URL(request.url).searchParams.get('id'));
  const photo = actor && id ? await taskPhoto(actor, id) : null;
  if (!photo) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(photo), {
    headers: {
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
