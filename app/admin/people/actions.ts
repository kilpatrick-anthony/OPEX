'use server';

import { redirect } from 'next/navigation';
import { getInternalUser } from '@/lib/internalUser';
import { hrDatabase } from '@/lib/hrDb';

export async function changeHrAccess(form: FormData) {
  const actor = await getInternalUser();
  if (actor?.role !== 'super_admin') redirect('/portal');
  const user = Number(form.get('user'));
  const person = Number(form.get('person'));
  const next = form.get('intent');
  const back = person > 0 && person <= 2_147_483_647 && Number.isInteger(person)
    ? `edit=${person}&` : 'review=1&';
  if (!Number.isInteger(user) || user < 1 || user > 2_147_483_647 || (next !== 'grant' && next !== 'revoke')) {
    redirect(`/admin/people?${back}error=access`);
  }

  const grant = next === 'grant';
  const sql = await hrDatabase();
  const result = await sql`
    WITH target AS (
      SELECT id, regexp_split_to_array(lower(trim(COALESCE(portalaccess, 'opex,oaker'))), '[[:space:]]*,[[:space:]]*') AS portals
      FROM users
      WHERE id = ${user} AND isactive AND role <> 'super_admin' AND (
        NOT ${grant} OR (role <> 'manager' AND (
          role = 'director' OR EXISTS (SELECT 1 FROM hr_people p WHERE p.user_id = users.id AND p.archived_at IS NULL)
        ))
      )
      FOR UPDATE
    ), changed AS (
      UPDATE users u SET portalaccess = array_to_string(
        CASE WHEN ${grant} THEN array_append(array_remove(t.portals, 'hr'), 'hr') ELSE array_remove(t.portals, 'hr') END, ',')
      FROM target t WHERE u.id = t.id RETURNING u.id
    ), audited AS (
      INSERT INTO hr_portal_access_events (user_id, actor_id, granted)
      SELECT id, ${actor.id}, ${grant} FROM changed
    )
    SELECT id FROM changed
  `;
  redirect(`/admin/people?${back}${result.length ? 'saved=1' : 'error=access'}`);
}
