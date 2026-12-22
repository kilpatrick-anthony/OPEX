import 'server-only';

import { actionDatabase } from '@/lib/db';
import { CURRENT_OAKER_STORES } from '@/lib/oakerStores';
import type { DevelopmentActor } from '@/lib/peopleDevelopmentDb';

export async function listCoachingFindings(ctx: DevelopmentActor, storeIds: number[] | null, finding?: number | null) {
  if (!ctx.hr || (ctx.user.role !== 'super_admin' && !ctx.user.portalAccess.includes('oaker'))) return [];
  const sql = await actionDatabase();
  return await sql`
    SELECT a.id, a.title, a.store, s.name AS store_name
    FROM oaker_actions a JOIN stores s ON s.id = a.store AND s.isactive
    JOIN users u ON u.id = ${ctx.user.id} AND u.isactive
    WHERE lower(trim(s.name)) = ANY(${[...CURRENT_OAKER_STORES]}::text[])
      AND (${ctx.editor} OR a.store = ANY(${ctx.hr.stores}::integer[]))
      AND (u.role IN ('director','super_admin') OR u.isofficialoakerchecker OR u.storeid = a.store)
      AND (${storeIds === null} OR a.store = ANY(${storeIds ?? []}::integer[]))
      AND (${finding ?? null}::integer IS NULL OR a.id = ${finding ?? null})
    ORDER BY a.created DESC LIMIT 50
  ` as Array<{ id: number; title: string; store: number; store_name: string }>;
}
