'use server';

import { redirect } from 'next/navigation';
import { dublinDate } from '@/lib/hrTypes';
import { minimumCultureResponses } from '@/lib/peopleDevelopment';
import { developmentDatabase, formId, getDevelopmentActor, textField } from '@/lib/peopleDevelopmentDb';

export async function saveStaffCultureUpdate(form: FormData) {
  const ctx = await getDevelopmentActor();
  const id = formId(textField(form, 'survey'));
  if (!ctx?.editor || !id) redirect('/staff/culture');
  const path = `/staff/culture/manage/${id}?result=`;
  const intent = textField(form, 'intent');
  const draft = { heard: textField(form, 'heard'), planned: textField(form, 'planned'), done: textField(form, 'done') };
  if (!['save','publish','withdraw'].includes(intent) || Object.values(draft).some((field) => field.length > 2000) ||
    (intent === 'publish' && (form.get('reviewed') !== 'yes' || !draft.heard || (!draft.planned && !draft.done)))) redirect(path + 'error');

  const sql = await developmentDatabase();
  const data = JSON.stringify(draft);
  const rows = intent === 'withdraw' ? await sql`
    UPDATE hr_culture_staff_updates SET published=NULL,published_at=NULL,edited_by=${ctx.user.id}
    WHERE survey_id=${id} AND published IS NOT NULL RETURNING survey_id
  ` : await sql`
    INSERT INTO hr_culture_staff_updates (survey_id,draft,published,published_at,edited_by)
    SELECT s.id,${data}::jsonb,CASE WHEN ${intent}='publish' THEN ${data}::jsonb END,
      CASE WHEN ${intent}='publish' THEN now() END,${ctx.user.id}
    FROM hr_culture_surveys s WHERE s.id=${id} AND s.published AND (s.closed OR s.closes<${dublinDate()}::date)
      AND (SELECT count(*) FROM hr_culture_responses r WHERE r.survey_id=s.id)>=${minimumCultureResponses}
    ON CONFLICT (survey_id) DO UPDATE SET draft=excluded.draft,edited_by=excluded.edited_by,
      published=COALESCE(excluded.published,hr_culture_staff_updates.published),
      published_at=COALESCE(excluded.published_at,hr_culture_staff_updates.published_at)
    RETURNING survey_id
  `;
  redirect(path + (rows.length ? 'saved' : 'error') + '#staff-update');
}
