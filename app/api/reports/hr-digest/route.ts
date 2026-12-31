import { mailCompany, portalAddress } from '@/lib/mailCompany';
import { sender } from '@/lib/mailBrand';
import { hrDatabase } from '@/lib/hrDb';
import { dublinDate } from '@/lib/hrTypes';
import { getTransport } from '@/lib/oakerTransport';
import { ensureCurrentPulse } from '@/lib/hrPulseDb';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ error: 'Unauthorised' }, { status: 401 });
  }
  try {
    await ensureCurrentPulse();
  } catch {
    console.error('Weekly pulse scheduling failed.');
  }
  if (process.env.HR_REMINDER_EMAILS !== 'true') return Response.json({ enabled: false });
  if (!process.env.NEXTAUTH_URL) return Response.json({ error: 'HR portal URL is missing' }, { status: 503 });

  const today = dublinDate();
  const monday = new Date(today).getUTCDay() === 1;
  const company=await mailCompany();
  const sql = await hrDatabase();
  const transport = getTransport();
  const url = new URL('/hr', portalAddress()).href;
  const queue = await sql`
    WITH deadlines AS (
      SELECT p.store_id, r.kind, r.due_date - ${today}::date AS days
      FROM hr_records r JOIN hr_people p ON p.id = r.person_id AND p.archived_at IS NULL
      WHERE (r.due_date <= ${today}::date + 30 OR (
          r.due_date IS NULL AND r.kind IN ('requirement', 'training') AND r.status <> 'complete'
        )) AND r.status NOT IN ('exempt', 'published')
        AND (r.status <> 'complete' OR r.kind IN ('permit', 'training'))
        AND r.kind NOT IN ('document', 'coaching')
    ), eligible AS (
      SELECT u.id, u.email, count(*)::integer AS items
      FROM users u JOIN deadlines d ON (
        u.role IN ('director', 'super_admin') OR EXISTS (
          SELECT 1 FROM hr_store_leads l
          JOIN hr_people lead ON lead.user_id = l.user_id AND lead.archived_at IS NULL
          JOIN stores s ON s.id = l.store_id AND s.isactive
          WHERE l.user_id = u.id AND l.store_id = d.store_id
        )
      )
      WHERE u.isactive AND trim(u.email) <> '' AND (
        u.role = 'super_admin' OR 'hr' = ANY(regexp_split_to_array(lower(trim(u.portalaccess)), '\\s*,\\s*'))
      ) AND (${monday} OR (d.kind IN ('permit', 'probation') AND d.days IN (14, 7, 0, -1)))
      GROUP BY u.id, u.email
    ), claimed AS (
      INSERT INTO hr_digest_deliveries AS delivery (digest_date, user_id)
      SELECT ${today}, id FROM eligible ORDER BY id
      ON CONFLICT (digest_date, user_id) DO UPDATE SET claimed_at = now()
      WHERE delivery.sent_at IS NULL AND delivery.claimed_at < now() - interval '15 minutes'
      RETURNING user_id, claimed_at::text AS claim
    )
    SELECT e.id, e.email, e.items, c.claim FROM eligible e JOIN claimed c ON e.id = c.user_id
  ` as Array<{ id: number; email: string; items: number; claim: string }>;

  let sent = 0;
  let failed = 0;
  async function send() {
    for (let item = queue.shift(); item; item = queue.shift()) {
      try {
        const response = await transport.sendMail({
          from: sender(company.name+' '+company.hr),
          to: item.email,
          subject: `${company.name} ${company.hr} ${monday?'weekly checklist':'deadline reminder'}`,
          text: `You have ${item.items} ${company.hr} ${item.items === 1 ? 'item' : 'items'} to review. Sign in to view the deadlines and take action.\n\n${url}`,
        });
        if (!response.accepted?.length) throw new Error('Mail was not accepted');
        await sql`UPDATE hr_digest_deliveries SET sent_at = now()
          WHERE digest_date = ${today} AND user_id = ${item.id} AND claimed_at = ${item.claim}::timestamptz`;
        sent++;
      } catch {
        failed++;
        console.error('HR digest delivery failed.');
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, send));
  return Response.json({ sent, failed }, { status: failed ? 502 : 200 });
}
