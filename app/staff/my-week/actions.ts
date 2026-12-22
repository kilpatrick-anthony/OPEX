'use server';

import { redirect } from 'next/navigation';
import { developmentDatabase, formId, getDevelopmentActor, textField } from '@/lib/peopleDevelopmentDb';

export async function publishNotice(form: FormData) {
  const ctx = await getDevelopmentActor();
  const title = textField(form, 'title'), body = textField(form, 'body'), audience = textField(form, 'audience');
  const store = formId(textField(form, 'store'));
  if (!ctx?.editor || !title || title.length > 120 || !body || body.length > 5000 ||
    !['all','leads','team'].includes(audience)) redirect('/staff/my-week?result=error');
  const sql = await developmentDatabase();
  const inserted = await sql`INSERT INTO hr_notices (title, body, store_id, audience, requires_ack)
    SELECT ${title}, ${body}, ${store}, ${audience}, ${form.get('ack') === 'on'}
    WHERE ${store}::integer IS NULL OR EXISTS (SELECT 1 FROM stores WHERE id = ${store} AND isactive)
    RETURNING id`;
  redirect(`/staff/my-week?result=${inserted.length ? 'saved' : 'error'}`);
}

export async function acknowledgeNotice(form: FormData) {
  const ctx = await getDevelopmentActor();
  const id = formId(textField(form, 'notice'));
  if (!ctx?.eligible || !id) redirect('/staff/my-week?result=error');
  const sql = await developmentDatabase();
  await sql`INSERT INTO hr_notice_receipts (notice_id, user_id)
    SELECT id, ${ctx.user.id} FROM hr_notices WHERE id = ${id} AND NOT archived AND requires_ack
      AND (store_id IS NULL OR store_id = ANY(${ctx.locations}::integer[]))
      AND (audience = 'all' OR audience = ${ctx.leader ? 'leads' : 'team'})
    ON CONFLICT DO NOTHING`;
  redirect('/staff/my-week');
}

export async function archiveNotice(form: FormData) {
  const ctx = await getDevelopmentActor();
  const id = formId(textField(form, 'notice'));
  if (!ctx?.editor || !id) redirect('/staff/my-week?result=error');
  const sql = await developmentDatabase();
  await sql`UPDATE hr_notices SET archived = true WHERE id = ${id}`;
  redirect('/staff/my-week?result=saved');
}
