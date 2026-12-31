'use server';
import { readStarterPolicy } from '@/lib/starterPolicyServer';
import { starterItems } from '@/lib/starterPolicy';


import { revalidatePath } from 'next/cache';
import { getHrActor } from '@/lib/hrAccess';
import { hrDatabase } from '@/lib/hrDb';

import { maxStaffImportBytes, previewStaffCsv, type ImportStore, type StaffImportPreview } from '@/lib/staffImport';

async function readUpload(form: FormData) {
  const file = form.get('staff');
  if (!file || typeof file === 'string' || !/\.csv$/i.test(file.name) || !file.size || file.size > maxStaffImportBytes) {
    return { error: 'Choose a CSV file under 256 KB. In Excel, save the sheet as CSV UTF-8.' };
  }
  try {
    return { csv: new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()) };
  } catch {
    return { error: 'Save the file as CSV UTF-8 and try again.' };
  }
}

async function prepare(form: FormData) {
  const actor = await getHrActor();
  if (!actor?.isAdmin) return { preview: { rows: [], error: 'Super Admin access is required.' } };
  const upload = await readUpload(form);
  if (upload.csv === undefined) return { preview: { rows: [], error: upload.error } };
  const sql = await hrDatabase();
  const [stores, people] = await Promise.all([
    sql`SELECT id, name FROM stores WHERE isactive ORDER BY name`,
    sql`SELECT name FROM hr_people`,
  ]);
  return { actor, sql, preview: previewStaffCsv(upload.csv, stores as ImportStore[], people.map((row) => String(row.name))) };
}

export async function previewStaffImport(form: FormData): Promise<StaffImportPreview> {
  const { preview } = await prepare(form);
  return preview;
}

export async function importStaff(form: FormData): Promise<StaffImportPreview & { imported?: number }> {
  const { actor, sql, preview } = await prepare(form);
  if (!actor || !sql || preview.error || !preview.rows.length || preview.rows.some((row) => row.issues.length)) return preview;

  const policy = form.get('checklist') === 'yes' ? (await readStarterPolicy()).policy : null;
  const input = preview.rows.map((row) => ({
    checklist: policy ? starterItems(policy,row.title) : [],
    name: row.name, title: row.title, store_id: row.home?.id ?? null,
    secondary_store_ids: row.secondary.map((store) => store.id), start_date: row.start,
  }));


  // Serialize against other profile inserts and edits, then check against the latest committed directory.
  const [, results] = await sql.transaction([
    sql`LOCK TABLE hr_people IN SHARE ROW EXCLUSIVE MODE`,
    sql`
      WITH input AS (
        SELECT * FROM jsonb_to_recordset(${JSON.stringify(input)}::jsonb)
          AS employee(name text, title text, store_id integer, secondary_store_ids integer[], start_date date, checklist jsonb)
      ), wanted_stores AS (
        SELECT store_id AS id FROM input WHERE store_id IS NOT NULL
        UNION SELECT unnest(secondary_store_ids) FROM input
      ), active_stores AS MATERIALIZED (
        SELECT s.id FROM stores s JOIN wanted_stores w ON w.id = s.id WHERE s.isactive FOR SHARE OF s
      ), inserted AS (
        INSERT INTO hr_people (name, title, store_id, secondary_store_ids, start_date)
        SELECT name, title, store_id, secondary_store_ids, start_date FROM input
        WHERE (SELECT count(*) FROM active_stores) = (SELECT count(*) FROM wanted_stores)
          AND NOT EXISTS (
            SELECT 1 FROM hr_people p JOIN input i
              ON lower(btrim(regexp_replace(p.name, '[[:space:]]+', ' ', 'g'))) = lower(i.name)
          )
        RETURNING id,name,start_date
      ), seeded AS (
        INSERT INTO hr_records (person_id, kind, title, status, due_date)
        SELECT p.id, item.value->>0, item.value->>1, 'open', p.start_date + (item.value->>2)::integer
        FROM inserted p JOIN input i ON i.name=p.name
        CROSS JOIN LATERAL jsonb_array_elements(i.checklist) item(value)
      )
      INSERT INTO hr_events (person_id, actor, event)
        SELECT id, ${actor.id}, 'Profile created by CSV import' FROM inserted RETURNING person_id
    `,
  ]);

  if (!results.length) return { rows: [], error: 'People or locations changed while importing. Run the preview again to check the file.' };
  revalidatePath('/admin/people');
  revalidatePath('/hr');
  return { rows: [], imported: results.length };
}

