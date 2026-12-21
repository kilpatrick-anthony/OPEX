import { getServerSession } from 'next-auth/next';
import { NextResponse } from 'next/server';
import { authOptions } from '@/lib/authOptions';
import { actionDatabase, getUserById } from '@/lib/db';
import { CURRENT_OAKER_STORES } from '@/lib/oakerStores';
import { photoId, PHOTO_PATH } from '@/lib/oakerPhotos';
import { priorities, statuses, transitions, type Action, type Activity } from '@/lib/actionPlan';
import { notifyNewActions } from '@/lib/actionMail';

export const dynamic = 'force-dynamic';

const error = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

async function access() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  const user = await getUserById(Number(session.user.id));
  if (!user?.isActive || (user.role !== 'super_admin' && !user.portalAccess.includes('oaker'))) return null;
  const canDelete = ['director', 'super_admin'].includes(user.role);
  const reviewer = canDelete || user.isOfficialOakerChecker;
  const sql = await actionDatabase();
  const stores = await sql`
    SELECT id, name FROM stores WHERE isactive AND (${reviewer} OR id = ${user.storeId})
      AND lower(trim(name)) = ANY(${Array.from(CURRENT_OAKER_STORES)}::text[]) ORDER BY name
  `;
  return { sql, user, reviewer, stores, canDelete };
}

export async function GET() {
  const ctx = await access();
  if (!ctx) return error('Access denied.', 403);
  const { sql, reviewer, stores } = ctx;
  const actions = await sql`
    SELECT id, store, title, kind, status, owner, priority, target::text, created, resolved, failures, revision, history
    FROM oaker_actions WHERE store = ANY(${stores.map(s => s.id)}::int[])
    ORDER BY resolved NULLS FIRST, created, id
  `;
  return NextResponse.json({ reviewer, stores, actions, canDelete: ctx.canDelete });
}

export async function POST(request: Request) {
  const ctx = await access();
  if (!ctx) return error('Access denied.', 403);
  const { sql, user, reviewer, stores } = ctx;
  const body = await request.json().catch(() => null);
  if (!stores.some(s => s.id === body?.store)) return error('Store unavailable.', 403);
  const { store, id, status, priority, target, photos } = body;
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const owner = typeof body.owner === 'string' ? body.owner.trim() : '';
  if (text.length > 4000 || owner.length > 120 || title.length > 500 || !priorities.includes(priority)) {
    return error('Check the description, priority and owner.');
  }
  if (target !== null && (typeof target !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(target)
    || !Number.isFinite(Date.parse(target)) || new Date(target).toISOString().slice(0, 10) !== target)) {
    return error('Enter a valid target date.');
  }
  if (!Array.isArray(photos) || photos.length > 4 || !photos.every(p => photoId(p))) return error('Invalid photos.');
  const ids = photos.map(photoId);
  const event: Activity = { by: user.name, at: new Date().toISOString(), label: 'Created', text, photos };
  let row;
  if (id === undefined) {
    if (!reviewer) return error('Only reviewers can add actions.', 403);
    if (!title) return error('Enter an action title.');
    event.label = `Created · ${priority} priority · ${owner || 'Unassigned'} · ${target || 'No target date'}`;
    [row] = await sql`
      WITH evidence AS (
        SELECT id FROM oaker_photos WHERE id = ANY(${ids}::uuid[]) AND owner_id = ${user.id}
        AND inspection_id IS NULL AND action_store IS NULL ORDER BY id FOR UPDATE
      ), created AS (
        INSERT INTO oaker_actions (store, title, kind, owner, priority, target, history)
        SELECT id, ${title}, 'adhoc', ${owner}, ${priority}, ${target}, ${JSON.stringify([event])}::jsonb
        FROM stores WHERE id = ${store} AND isactive AND (SELECT count(*) FROM evidence) = ${ids.length}
        RETURNING id, store
      ), linked AS (
        UPDATE oaker_photos SET action_store = created.store FROM created WHERE oaker_photos.id IN (SELECT id FROM evidence)
      ) SELECT id FROM created
    `;
    if (row) await notifyNewActions(store);
  } else {
    if (!Number.isInteger(id)) return error('Invalid action.');
    const [current] = await sql`
      SELECT id, kind, status, revision, owner, priority, target::text FROM oaker_actions
      WHERE id = ${id} AND store = ${store}
    ` as Action[];
    if (!current || current.revision !== body.revision) return error('This action changed. Reopen it to see the latest update.', 409);
    if (current.status === 'resolved') return error('This action is already resolved.', 409);
    const changed = current.status !== status;
    if (changed && !transitions(current, reviewer).includes(status)) return error('This status change is not allowed.', 403);
    if (changed && current.status === 'review' && status === 'progress' && !text) return error('Add feedback before returning this action.');
    if (changed && status === 'review' && !text && !photos.length) return error('Describe the fix or attach evidence for review.');
    const changes: string[] = [];
    if (changed) changes.push(current.status === 'review' && status === 'progress' ? 'Returned for follow-up' : statuses[status as Action['status']]);
    if (owner !== current.owner) changes.push(owner ? 'Assigned to ' + owner : 'Unassigned');
    if (target !== current.target) changes.push(target ? 'Target ' + target : 'Target removed');
    if (priority !== current.priority) changes.push(priority + ' priority');
    if (!changes.length && !text && !photos.length) return error('Add an update, attach evidence or change a field.');
    event.label = changes.join(' · ') || 'Progress update';
    [row] = await sql`
      WITH evidence AS (
        SELECT id FROM oaker_photos WHERE id = ANY(${ids}::uuid[]) AND owner_id = ${user.id}
        AND inspection_id IS NULL AND action_store IS NULL ORDER BY id FOR UPDATE
      ), updated AS (
        UPDATE oaker_actions SET status = ${status}, priority = ${priority}, owner = ${owner}, target = ${target},
          resolved = CASE WHEN ${status === 'resolved'} THEN now() END,
          revision = revision + 1, history = history || ${JSON.stringify([event])}::jsonb
        WHERE id = ${id} AND store = ${store} AND revision = ${current.revision} AND resolved IS NULL
          AND EXISTS (SELECT 1 FROM stores WHERE id = ${store} AND isactive)
          AND (SELECT count(*) FROM evidence) = ${ids.length}
        RETURNING id, store
      ), linked AS (
        UPDATE oaker_photos SET action_store = updated.store FROM updated WHERE oaker_photos.id IN (SELECT id FROM evidence)
      ) SELECT id FROM updated
    `;
  }
  if (!row) return error('The action or evidence changed. Refresh and try again.', 409);
  return NextResponse.json({ id: row.id });
}

export async function DELETE(request: Request) {
  const ctx = await access();
  if (!ctx?.canDelete) return error('Only directors and super admins can delete actions.', 403);
  const { sql, stores } = ctx;
  const { id, store, revision } = (await request.json().catch(() => null)) ?? {};
  if (![id, store, revision].every(n => Number.isInteger(n) && n > 0 && n <= 2147483647)) {
    return error('Invalid action details.');
  }
  if (!stores.some(s => s.id === store)) return error('Store unavailable.', 403);

  // Mail records cascade. Only delete photos uploaded directly to this action.
  const [deleted] = await sql`
    WITH removed AS (
      DELETE FROM oaker_actions
      WHERE id = ${id} AND store = ${store} AND revision = ${revision}
        AND EXISTS (SELECT 1 FROM stores WHERE id = ${store} AND isactive)
      RETURNING id, history
    ), evidence AS (
      SELECT url FROM removed
      CROSS JOIN LATERAL jsonb_array_elements(history) AS entry
      CROSS JOIN LATERAL jsonb_array_elements_text(entry->'photos') AS photo(url)
    ), cleanup AS (
      DELETE FROM oaker_photos WHERE action_store = ${store} AND inspection_id IS NULL
        AND (${PHOTO_PATH}::text || id::text) IN (SELECT url FROM evidence)
    )
    SELECT id FROM removed
  `;
  if (!deleted) return error('This action changed or was removed. Close it and refresh before trying again.', 409);
  return NextResponse.json({ id: deleted.id });
}
