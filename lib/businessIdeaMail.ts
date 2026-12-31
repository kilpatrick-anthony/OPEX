import { mailCompany, portalAddress } from '@/lib/mailCompany';
import { sender } from '@/lib/mailBrand';
import 'server-only';

import { getTransport } from '@/lib/oakerTransport';
import { ideaNotificationsEnabled, staffInputDatabase } from '@/lib/staffInputDb';

type Delivery = { recipient_id: number; lease: string; items: string[] };

export async function sendBusinessIdeaMail(ideaId: string | null = null) {
  if (!ideaNotificationsEnabled()) return { sent: 0, failed: 0 };

  const company=await mailCompany();
  const origin=portalAddress();
  const sql = await staffInputDatabase();
  const due = await sql`
    WITH due AS (
      SELECT m.idea_id,m.recipient_id FROM business_idea_mail m
      JOIN business_idea_mail_recipients r ON r.id=m.recipient_id
      WHERE m.sent_at IS NULL AND (m.claimed_at IS NULL OR m.claimed_at<now()-interval '15 minutes')
        AND (${ideaId}::uuid IS NULL OR m.idea_id=${ideaId}::uuid)
      ORDER BY m.queued_at,m.recipient_id,m.idea_id LIMIT 100 FOR UPDATE OF m SKIP LOCKED
    ), claimed AS (
      UPDATE business_idea_mail m SET claimed_at=now() FROM due
      WHERE m.idea_id=due.idea_id AND m.recipient_id=due.recipient_id
      RETURNING m.recipient_id,m.idea_id,m.claimed_at
    )
    SELECT recipient_id,claimed_at::text AS lease,array_agg(idea_id) AS items
    FROM claimed GROUP BY recipient_id,claimed_at
  ` as Delivery[];
  if (!due.length) return { sent: 0, failed: 0 };

  const url = new URL('/staff/ideas/inbox', origin).href;
  const transport = getTransport({ connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 8000 });
  let sent = 0;
  let failed = 0;

  async function send() {
    for (let delivery = due.shift(); delivery; delivery = due.shift()) {
      try {
        const [recipient] = await sql`SELECT email FROM business_idea_mail_recipients WHERE id=${delivery.recipient_id}`;
        if (!recipient) continue;
        const count = delivery.items.length;
        const info = await transport.sendMail({
          from: sender(company.name+' '+company.ideas),
          to: recipient.email,
          subject: `${company.ideas} · ${count} new ${count===1?'idea':'ideas'}`,
          text: `${count === 1 ? 'A new idea is ready' : `${count} ideas are ready`} for review. Sign in to read the submission in the Ideas Inbox.\n\n${url}`,
        });
        if (!info.accepted?.length) throw new Error('Mail was not accepted');
        await sql`UPDATE business_idea_mail SET sent_at=now()
          WHERE recipient_id=${delivery.recipient_id} AND claimed_at=${delivery.lease}::timestamptz AND idea_id=ANY(${delivery.items}::uuid[])`;
        sent++;
      } catch {
        failed++;
        console.error('Staff idea notification failed.');
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(4, due.length) }, send));
  return { sent, failed };
}
