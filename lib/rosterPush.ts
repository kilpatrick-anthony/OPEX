import 'server-only';
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { scope } from '@/lib/companyServer';
import { rosterDatabase } from '@/lib/hrRosterDb';
import type { HrActor } from '@/lib/hrAccess';

export async function publicKey() {
  const sql = await rosterDatabase();
  const [existing] = await sql`SELECT public_key FROM hr_push_keys WHERE scope=${scope}`;
  if (existing) return existing.public_key as string;
  const keys = generateVAPIDKeys();
  const [saved] = await sql`INSERT INTO hr_push_keys VALUES(${scope},${keys.publicKey},${keys.privateKey})
   ON CONFLICT(scope) DO UPDATE SET scope=excluded.scope RETURNING public_key`;
  return saved.public_key as string;
}

export async function register(actor: HrActor, endpoint: string, keys?: { auth: string; p256dh: string }) {
  const url = new URL(endpoint);
  if (
    !actor.personId ||
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    endpoint.length > 1900 ||
    !/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(
      url.hostname,
    )
  )
    return false;
  const sql = await rosterDatabase();
  if (!keys) {
    await sql`DELETE FROM hr_push_devices WHERE scope=${scope} AND endpoint=${endpoint} AND user_id=${actor.id}`;
    return true;
  }
  if (!/^[A-Za-z0-9_-]{22}$/.test(keys.auth) || !/^[A-Za-z0-9_-]{87}$/.test(keys.p256dh)) return false;
  await sql`INSERT INTO hr_push_devices VALUES(${scope},${endpoint},${actor.id},${JSON.stringify({ auth: keys.auth, p256dh: keys.p256dh })}::jsonb)
   ON CONFLICT(scope,endpoint) DO UPDATE SET user_id=excluded.user_id,keys=excluded.keys`;
  return true;
}

export async function notifyShifts(ids: number[], event: 'published' | 'cancelled' | 'exchanged') {
  const sql = await rosterDatabase();
  const devices = await sql`SELECT DISTINCT d.endpoint,d.keys,k.public_key,k.secret
   FROM hr_roster_shifts r JOIN hr_people p ON p.id=r.person_id AND p.archived_at IS NULL
   JOIN hr_push_devices d ON d.scope=r.scope AND d.user_id=p.user_id
   JOIN hr_push_keys k ON k.scope=d.scope
   WHERE r.scope=${scope} AND r.id=ANY(${ids}::int[]) AND r.published_at IS NOT NULL
   AND coalesce((SELECT alerts FROM hr_roster_policy WHERE scope=r.scope),true)`;
  const subject = process.env.NEXTAUTH_URL || 'https://' + process.env.VERCEL_URL;
  const results = await Promise.allSettled(
    devices.map(async (d) => {
      try {
        await sendNotification({ endpoint: d.endpoint, keys: d.keys }, JSON.stringify({ event }), {
          vapidDetails: { subject, publicKey: d.public_key, privateKey: d.secret },
          TTL: 3600,
          timeout: 4500,
        });
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410)
          await sql`DELETE FROM hr_push_devices WHERE scope=${scope} AND endpoint=${d.endpoint} AND keys=${JSON.stringify(d.keys)}::jsonb`;
        else throw error;
      }
    }),
  );
  if (results.some((r) => r.status === 'rejected')) console.warn('Roster push delivery incomplete');
}
