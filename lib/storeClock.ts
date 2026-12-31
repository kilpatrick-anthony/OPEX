import 'server-only';
import { randomBytes, randomInt, createHmac } from 'node:crypto';
import type { HrActor } from '@/lib/hrAccess';
import { scope } from '@/lib/companyServer';
import { userCanAccessPortal } from '@/lib/portalAccess';
import { punch, rosterDatabase } from '@/lib/hrRosterDb';

function digest(kind: string, value: string) {
  const key = process.env.NEXTAUTH_SECRET || process.env.JWT_SECRET;
  if (!key || key.length < 32) throw Error('Missing clock secret');
  return createHmac('sha256', key)
    .update(JSON.stringify([scope, kind, value]))
    .digest('hex');
}
export async function provision(actor: HrActor, store: number | null, action: string) {
  const sql = await rosterDatabase();
  if (action === 'pin' && actor.personId && !store) {
    const code = randomInt(10000000, 100000000).toString();
    await sql`INSERT INTO hr_clock_codes(scope,person_id,user_id,digest) VALUES(${scope},${actor.personId},${actor.id},${digest('pin', code)})
 ON CONFLICT(scope,person_id) DO UPDATE SET digest=excluded.digest,user_id=excluded.user_id`;
    return { code };
  }
  if (!store || (!actor.isDirector && !actor.stores.includes(store))) return null;
  if (action === 'disconnect') {
    await sql`DELETE FROM hr_clock_devices WHERE scope=${scope} AND store_id=${store}`;
    return { code: '' };
  }
  if (action !== 'pair') return null;
  const code = randomBytes(8).toString('hex');
  const rows = await sql`INSERT INTO hr_clock_devices(scope,store_id,pairing,pair_until)
 SELECT ${scope},id,${digest('pair', code)},now()+interval '5 minutes' FROM stores WHERE id=${store} AND isactive
 ON CONFLICT(scope,store_id) DO UPDATE SET pairing=excluded.pairing,pair_until=excluded.pair_until RETURNING store_id`;
  return rows.length ? { code } : null;
}
export async function pair(code: string) {
  if (!/^[a-f0-9]{16}$/.test(code)) return null;
  const sql = await rosterDatabase();
  const token = randomBytes(32).toString('hex');
  const rows =
    await sql`UPDATE hr_clock_devices SET pairing=NULL,token=${digest('session', token)},expires=now()+interval '12 hours',
 attempts=0,window_start=now() WHERE scope=${scope} AND pairing=${digest('pair', code)} AND pair_until>now() RETURNING store_id`;
  return rows.length ? token : null;
}
export async function station(raw: string) {
  if (!raw) return null;
  const sql = await rosterDatabase();
  const [store] =
    await sql`SELECT s.name,EXISTS(SELECT 1 FROM hr_roster_radius g WHERE g.store_id=s.id AND g.scope=d.scope) AS restricted
 FROM hr_clock_devices d JOIN stores s ON s.id=d.store_id AND s.isactive
 WHERE d.scope=${scope} AND d.token=${digest('session', raw)} AND d.expires>now()`;
  return store ?? null;
}
export async function record(raw: string, pin: string, start: boolean, point?: Parameters<typeof punch>[4]) {
  if (!raw || !/^\d{8}$/.test(pin)) return false;
  const sql = await rosterDatabase();
  const token = digest('session', raw),
    code = digest('pin', pin);
  const [device] = await sql`UPDATE hr_clock_devices SET
 attempts=CASE WHEN window_start<=now()-interval '1 minute' THEN 1 ELSE attempts+1 END,
 window_start=CASE WHEN window_start<=now()-interval '1 minute' THEN now() ELSE window_start END
 WHERE scope=${scope} AND token=${token} AND expires>now() AND (attempts<10 OR window_start<=now()-interval '1 minute')
 RETURNING store_id`;
  if (!device) return false;
  const rows = await sql`SELECT r.id,r.version,p.user_id,p.id AS person,u.role,u.portalaccess
 FROM hr_clock_codes c JOIN hr_people p ON p.id=c.person_id AND p.user_id=c.user_id AND p.archived_at IS NULL
 JOIN users u ON u.id=p.user_id AND u.isactive JOIN stores s ON s.id=${device.store_id} AND s.isactive
 JOIN hr_roster_shifts r ON r.scope=c.scope AND r.person_id=p.id AND r.store_id=s.id
 WHERE c.scope=${scope} AND c.digest=${code} AND r.published_at IS NOT NULL AND r.cancelled_at IS NULL AND r.clock_out IS NULL
 AND CASE WHEN ${start} THEN r.clock_in IS NULL AND (s.id=p.store_id OR s.id=ANY(p.secondary_store_ids))
 AND now() BETWEEN r.starts-make_interval(mins=>coalesce((SELECT early FROM hr_roster_policy WHERE scope=r.scope),60)) AND r.ends
 ELSE r.clock_in IS NOT NULL END LIMIT 2`;
  const row = rows[0];
  if (
    rows.length !== 1 ||
    row.role === 'manager' ||
    (row.role !== 'super_admin' && !userCanAccessPortal(row.portalaccess, 'hr'))
  )
    return false;
  return punch({ id: row.user_id, personId: row.person }, row.id, start, row.version, point, {
    token,
    digest: code,
  });
}
