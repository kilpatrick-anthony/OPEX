'use server';

import { randomUUID } from 'node:crypto';
import { getHrActor } from '@/lib/hrAccess';
import { recruitmentDb } from '@/lib/hrRecruitment';
import { dublinDate } from '@/lib/hrTypes';

export async function submitApplication(previous: string, form: FormData) {
  const field = (key: string) => String(form.get(key) ?? '').trim();
  const source = field('source') || 'Careers';
  const manual = source !== 'Careers';
  const actor = manual ? await getHrActor() : null;
  if (manual && (!actor?.isDirector || !['Indeed', 'Email', 'Referral'].includes(source))) return 'Access denied.';
  const vacancy = field('job');
  const name = field('name');
  const email = field('email').toLowerCase();
  const phone = field('phone');
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(vacancy) ||
      !name || name.length > 120 || phone.length > 40 || email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Check the vacancy, name and email address.';
  const file = form.get('cv');
  if (!file || typeof file === 'string' || !file.size || file.size > 2 * 1024 * 1024) return 'Choose a PDF up to 2 MB.';
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!bytes.subarray(0,5).equals(Buffer.from('%PDF-')) || !bytes.includes('%%EOF')) return 'Choose a valid PDF.';
  const sql = await recruitmentDb();
  const today = dublinDate();
  const [, rows] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431924)`,
    sql`WITH available AS (
      SELECT id FROM hr_vacancies WHERE id=${vacancy} AND state <> 'template'
      AND (${manual} OR (state='published' AND apply_url='' AND (closing IS NULL OR closing>=${today}::date)))
      FOR SHARE
    ), inserted AS (
      INSERT INTO hr_applications(id,vacancy,name,email,phone,cv,source,changed_by)
      SELECT ${randomUUID()}::uuid,id,${name},${email},${phone},decode(${bytes.toString('base64')},'base64'),${source},${actor?.id ?? null}
      FROM available WHERE ${manual} OR (SELECT count(*) FROM hr_applications
        WHERE source='Careers' AND created_at>=now()-interval '24 hours') < 300
      ON CONFLICT(vacancy,email) DO NOTHING RETURNING id
    ) SELECT EXISTS(SELECT FROM available) AS available, EXISTS(SELECT FROM inserted) AS saved,
      EXISTS(SELECT FROM hr_applications WHERE vacancy=${vacancy} AND email=${email}) AS duplicate`,
  ]);
  if (!rows[0].available) return 'This vacancy is no longer accepting applications here.';
  if (rows[0].duplicate && manual) return 'An application with this email already exists for the vacancy.';
  if (!rows[0].saved && !rows[0].duplicate) return 'Applications are temporarily unavailable. Please try again later.';
  return 'received';
}
