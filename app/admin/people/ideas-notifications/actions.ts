'use server';

import { redirect } from 'next/navigation';
import { getInternalUser } from '@/lib/internalUser';
import { staffInputDatabase } from '@/lib/staffInputDb';

const page = '/admin/people/ideas-notifications';

export async function saveIdeaRecipients(form: FormData) {
  const user = await getInternalUser();
  if (user?.role !== 'super_admin') redirect('/portal');
  const mode = form.get('mode');
  const version = Number(form.get('version'));
  const selected = [...new Set(form.getAll('recipient').map((raw) => typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : NaN))];
  if ((mode !== 'all' && mode !== 'selected') || !Number.isInteger(version) || version < 0 ||
      selected.some((id) => !Number.isInteger(id) || id < 1 || id > 2_147_483_647)) redirect(page+'?result=error');

  const recipients = mode === 'all' ? null : selected;
  const sql = await staffInputDatabase();
  const changed = await sql`
    WITH saved AS (
      INSERT INTO business_idea_mail_settings (id,recipient_ids,version,updated_by)
      SELECT true,${recipients}::integer[],1,${user.id}
      WHERE (${version}=0 OR EXISTS (SELECT 1 FROM business_idea_mail_settings WHERE id AND version=${version}))
        AND (${recipients}::integer[] IS NULL OR cardinality(${recipients}::integer[]) = (
          SELECT count(*) FROM users WHERE id=ANY(${recipients}::integer[])
            AND isactive AND role IN ('director','super_admin') AND trim(email)<>''
        ))
      ON CONFLICT (id) DO UPDATE SET recipient_ids=excluded.recipient_ids,version=business_idea_mail_settings.version+1,updated_by=excluded.updated_by
        WHERE business_idea_mail_settings.version=${version}
      RETURNING recipient_ids
    ), remove_pending AS (
      DELETE FROM business_idea_mail m USING saved s WHERE m.sent_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM users u WHERE u.id=m.recipient_id AND u.isactive AND trim(u.email)<>''
            AND u.role IN ('director','super_admin')
            AND CASE WHEN s.recipient_ids IS NULL THEN u.role='director' ELSE u.id=ANY(s.recipient_ids) END
        )
    )
    SELECT recipient_ids FROM saved
  `;
  redirect(page + (changed.length ? '?result=saved' : '?result=error'));
}
