import 'server-only';
import { neon } from '@neondatabase/serverless';
import { scope } from '@/lib/companyServer';
import { getInternalUser } from '@/lib/internalUser';
import { parseCompany, portalOrigin, type Company } from '@/lib/company';
import { redirect } from 'next/navigation';

let ready: Promise<unknown> | undefined;
async function directory() {
  const user = await getInternalUser();
  if (user?.role !== 'super_admin') redirect('/portal');
  const sql = neon(process.env.DATABASE_URL!);
  ready ??= sql
    .transaction([
      sql`SELECT pg_advisory_xact_lock(56431978)`,
      sql`CREATE TABLE IF NOT EXISTS portal_client_profiles(
 scope text NOT NULL, owner_id int NOT NULL REFERENCES users(id), id uuid NOT NULL,
 settings jsonb NOT NULL, origin text NOT NULL, revision int NOT NULL DEFAULT 1,
 archived boolean NOT NULL DEFAULT false,PRIMARY KEY(scope,owner_id,id))`,
      sql`CREATE UNIQUE INDEX IF NOT EXISTS portal_client_domain ON portal_client_profiles(scope,owner_id,origin)
 WHERE origin<>'' AND NOT archived`,
    ])
    .catch((e) => {
      ready = undefined;
      throw e;
    });
  await ready;
  return { sql, owner: user.id };
}

export async function profiles() {
  const { sql, owner } = await directory();
  const rows = await sql`SELECT id,settings,origin,revision,archived FROM portal_client_profiles
 WHERE scope=${scope} AND owner_id=${owner} ORDER BY archived,lower(settings->>'name'),id`;
  return rows.map((row) => ({
    id: String(row.id),
    company: parseCompany(row.settings) as Company,
    origin: portalOrigin(row.origin) ?? '',
    revision: Number(row.revision),
    archived: Boolean(row.archived),
  }));
}

export async function changeProfile(data: FormData) {
  const { sql, owner } = await directory();
  const field = (key: string) => String(data.get(key) ?? '');
  const id = field('id'),
    action = field('action'),
    revision = Number(field('revision'));
  if (
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id) ||
    !data.has('revision') ||
    !Number.isSafeInteger(revision) ||
    revision < 0
  )
    return 'invalid';
  try {
    if (action === 'archive' || action === 'restore') {
      const rows =
        await sql`UPDATE portal_client_profiles SET archived=${action === 'archive'},revision=revision+1
 WHERE scope=${scope} AND owner_id=${owner} AND id=${id} AND revision=${revision} AND archived=${action === 'restore'} RETURNING id`;
      return rows.length ? 'saved' : 'stale';
    }
    const company = parseCompany(Object.fromEntries(data));
    const origin = portalOrigin(field('origin'));
    if (action !== 'save' || !company || origin === null) return 'invalid';
    const settings = JSON.stringify(company);
    const rows =
      revision === 0
        ? await sql`INSERT INTO portal_client_profiles(scope,owner_id,id,settings,origin) VALUES
 (${scope},${owner},${id},${settings}::jsonb,${origin}) RETURNING id`
        : await sql`UPDATE portal_client_profiles SET settings=${settings}::jsonb,origin=${origin},revision=revision+1
 WHERE scope=${scope} AND owner_id=${owner} AND id=${id} AND revision=${revision} AND NOT archived RETURNING id`;
    return rows.length ? 'saved' : 'stale';
  } catch (error) {
    if ((error as { code?: string }).code === '23505') return 'duplicate';
    throw error;
  }
}
