'use server';

import { redirect } from 'next/navigation';
import { developmentDatabase, formId, getDevelopmentActor, textField } from '@/lib/peopleDevelopmentDb';

export async function publishHandbookArticle(form: FormData) {
  const ctx = await getDevelopmentActor();
  const title = textField(form, 'title'), body = textField(form, 'body'), category = textField(form, 'category');
  const previous = formId(textField(form, 'previous'));
  const store = formId(textField(form, 'store'));
  if (!ctx?.editor || !title || title.length > 120 || !body || body.length > 18000 ||
      !category || category.length > 80) redirect('/staff/handbook?result=error');
  const sql = await developmentDatabase();
  const inserted = await sql`
    WITH previous AS (
      UPDATE hr_handbook_articles SET archived = true WHERE id = ${previous} AND NOT archived
        AND (${store}::integer IS NULL OR EXISTS (SELECT 1 FROM stores WHERE id = ${store} AND isactive))
      RETURNING id, revision
    )
    INSERT INTO hr_handbook_articles (previous_id, title, body, category, store_id, revision)
    SELECT previous.id, ${title}, ${body}, ${category}, ${store}::integer, previous.revision + 1 FROM previous
    UNION ALL SELECT NULL::integer, ${title}, ${body}, ${category}, ${store}::integer, 1
      WHERE ${previous}::integer IS NULL AND (${store}::integer IS NULL OR EXISTS (SELECT 1 FROM stores WHERE id = ${store} AND isactive))
    RETURNING id
  `;
  redirect(`/staff/handbook?result=${inserted.length ? 'saved' : 'error'}`);
}

export async function archiveHandbookArticle(form: FormData) {
  const ctx = await getDevelopmentActor();
  const id = formId(textField(form, 'article'));
  if (!ctx?.editor || !id) redirect('/staff/handbook?result=error');
  const sql = await developmentDatabase();
  await sql`UPDATE hr_handbook_articles SET archived = true WHERE id = ${id}`;
  redirect('/staff/handbook?result=saved');
}
