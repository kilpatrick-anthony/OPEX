import { mailCompany, portalAddress } from '@/lib/mailCompany';
import { sender } from '@/lib/mailBrand';
import { actionDatabase } from '@/lib/db';
import { getTransport } from '@/lib/oakerTransport';
import { kinds, statuses, type Action } from '@/lib/actionPlan';

type Notice = Pick<Action, 'id' | 'store' | 'title' | 'kind' | 'status' | 'owner'> & {
  name: string; recipient: string; stage: number; days: number;
};

// Claim individual deliveries before grouping. Concurrent jobs skip live claims.
// A timeout or failed SMTP delivery can be retried without resending successful mail.
export async function dispatchActions(newForStore: number | null = null) {
  const company=await mailCompany();
  const origin=portalAddress();
  const sql = await actionDatabase();
  const rows = await sql`
    WITH due AS (
      SELECT a.*, s.name, floor(extract(epoch FROM now() - a.created)/86400)::int AS days,
        CASE WHEN a.created <= now() - interval '672 hours' THEN 28
             WHEN a.created <= now() - interval '336 hours' THEN 14 ELSE 0 END AS stage
      FROM oaker_actions a JOIN stores s ON s.id = a.store AND s.isactive
      WHERE a.resolved IS NULL AND (${newForStore}::int IS NULL OR a.store = ${newForStore})
    ), addresses AS (
      SELECT DISTINCT d.id, d.stage, lower(trim(u.email)) AS recipient
      FROM due d JOIN users u ON u.isactive AND (
        (u.role = 'manager' AND u.storeid = d.store) OR
        (d.stage > 0 AND u.role IN ('director','super_admin'))
      )
      WHERE trim(u.email) <> '' AND (${newForStore}::int IS NULL OR d.stage = 0)
        AND NOT EXISTS (SELECT 1 FROM oaker_action_mail m
          WHERE m.action = d.id AND m.stage = d.stage AND m.sent IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM oaker_action_mail r WHERE r.action = d.id
              AND r.stage = d.stage AND r.recipient = lower(trim(u.email))))
    ), claimed AS (
      INSERT INTO oaker_action_mail AS m (action, stage, recipient)
      SELECT id, stage, recipient FROM addresses ORDER BY id, stage, recipient
      ON CONFLICT (action,stage,recipient) DO UPDATE SET claimed = now()
        WHERE m.sent IS NULL AND m.claimed < now() - interval '15 minutes'
      RETURNING action, stage, recipient
    )
    SELECT d.id, d.store, d.name, d.title, d.status, d.kind, d.owner, d.days, c.stage, c.recipient
    FROM claimed c JOIN due d ON d.id = c.action ORDER BY c.stage DESC, d.days DESC, d.id
  ` as Notice[];
  const groups = new Map<string, Notice[]>();
  for (const row of rows) {
    const key = row.store + ':' + row.recipient;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }

  let sent = 0;
  let failed = 0;
  if (!groups.size) return { sent, failed };
  const transport = getTransport();
  const base = origin;
  const queue = Array.from(groups.values());
  async function worker() {
    while (queue.length) {
      const items = queue.shift()!;
      const { recipient, store, name, stage } = items[0];
      const headline = stage === 28 ? 'Final warning' : stage === 14 ? 'Two-week reminder' : 'New actions';
      const lines = items.map(item => {
        const label = item.stage === 28 ? 'FINAL WARNING' : item.stage === 14 ? 'REMINDER' : 'NEW';
        return `[${label}] #${item.id} · ${kinds[item.kind]} · ${item.title}\n${statuses[item.status]} · ${item.days} days open · ${item.owner || 'Unassigned'}`;
      });
      try {
        const info = await transport.sendMail({
          from: sender(company.name+' '+company.oaker),
          to: { name, address: recipient },
          subject: `${company.oaker} · ${name} · ${headline} (${items.length})`,
          text: [`Action plan for ${name}`, ...lines, 'Please update these actions and submit evidence for review.',
            new URL('/oaker/actions?store=' + store, base).href].join('\n\n'),
        });
        if (!info.accepted?.length) throw new Error('Mail rejected');
        await sql`UPDATE oaker_action_mail SET sent = now() WHERE recipient = ${recipient}
          AND (action, stage) IN (SELECT id, stage FROM jsonb_to_recordset(${JSON.stringify(items)}::jsonb)
            AS delivered(id int, stage int))`;
        sent++;
      } catch {
        failed++;
        console.error('Oaker action notification failed for store', store);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, groups.size) }, worker));
  return { sent, failed };
}

export async function notifyNewActions(store: number) {
  try {
    await dispatchActions(store);
  } catch {
    // The daily job also picks up unsent notices. Never fail an already saved check.
    console.error('Oaker action notifications pending for store', store);
  }
}
