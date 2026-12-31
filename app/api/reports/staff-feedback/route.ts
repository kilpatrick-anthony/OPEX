import { mailCompany, portalAddress } from '@/lib/mailCompany';
import { sender } from '@/lib/mailBrand';
import { staffInputDatabase } from '@/lib/staffInputDb';
import { getTransport } from '@/lib/oakerTransport';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ error: 'Unauthorised' }, { status: 401 });
  }
  if (process.env.STAFF_FEEDBACK_EMAILS !== 'true') return Response.json({ enabled: false });
  if (!process.env.NEXTAUTH_URL) return Response.json({ error: 'Staff portal URL is missing' }, { status: 503 });

  const company=await mailCompany();
  const sql = await staffInputDatabase();
  const transport = getTransport();
  const url = new URL('/staff/feedback/inbox', portalAddress()).href;
  const rows = await sql`
    WITH due AS (
      SELECT m.feedback_id, m.director_id FROM staff_feedback_mail m
      JOIN users u ON u.id = m.director_id AND u.isactive AND u.role = 'director'
      WHERE m.sent_at IS NULL AND (m.claimed_at IS NULL OR m.claimed_at < now() - interval '15 minutes')
      ORDER BY m.director_id, m.feedback_id
      FOR UPDATE OF m SKIP LOCKED
    ), claimed AS (
      UPDATE staff_feedback_mail m SET claimed_at = now()
      FROM due
      WHERE m.feedback_id = due.feedback_id AND m.director_id = due.director_id
      RETURNING m.feedback_id, m.director_id, m.claimed_at
    )
    SELECT u.email, c.director_id, c.claimed_at::text AS lease, array_agg(c.feedback_id) AS items
    FROM claimed c JOIN users u ON u.id = c.director_id
    GROUP BY u.email, c.director_id, c.claimed_at
  ` as Array<{ email: string; director_id: number; lease: string; items: string[] }>;

  let sent = 0;
  let failed = 0;
  async function send() {
    for (let row = rows.shift(); row; row = rows.shift()) {
      try {
        const [recipient] = await sql`SELECT email FROM users WHERE id = ${row.director_id} AND isactive AND role = 'director'`;
        if (!recipient) continue;
        const info = await transport.sendMail({
          from: sender(company.name+' '+'Staff Feedback'),
          to: recipient.email,
          subject: `${company.name} staff feedback to review`,
          text: `New anonymous feedback is available. Sign in to read it.\n\n${url}`,
        });
        if (!info.accepted?.length) throw new Error('Mail was not accepted');
        await sql`UPDATE staff_feedback_mail SET sent_at = now()
          WHERE director_id = ${row.director_id} AND claimed_at = ${row.lease}::timestamptz AND feedback_id = ANY(${row.items}::uuid[])`;
        sent++;
      } catch {
        failed++;
        console.error('Staff feedback notification failed.');
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(4, rows.length) }, send));
  return Response.json({ sent, failed }, { status: failed ? 502 : 200 });
}
