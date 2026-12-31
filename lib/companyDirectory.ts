import { trialDate } from './clientAccess';
import 'server-only';
import { dedicated, workspaceSql } from './workspaceDb';
import { scope } from '@/lib/companyServer';
import { getInternalUser } from '@/lib/internalUser';
import { parseModules, parseCompany, portalOrigin, type Company } from '@/lib/company';
import { redirect } from 'next/navigation';

export const stages = ['Onboarding', 'Trial', 'Active', 'Paused', 'Cancelled'] as const;
export type Stage = (typeof stages)[number];

let ready: Promise<unknown> | undefined;
async function directory() {
  const user = await getInternalUser();
  if (dedicated || user?.role !== 'super_admin') redirect('/portal');
  const sql = await workspaceSql();
  ready ??= sql
    .transaction([
      sql`SELECT pg_advisory_xact_lock(56431978)`,
      sql`CREATE TABLE IF NOT EXISTS portal_client_profiles(
 scope text NOT NULL, owner_id int NOT NULL REFERENCES users(id), id uuid NOT NULL,
 settings jsonb NOT NULL, origin text NOT NULL, revision int NOT NULL DEFAULT 1,
 archived boolean NOT NULL DEFAULT false,PRIMARY KEY(scope,owner_id,id))`,
      sql`ALTER TABLE portal_client_profiles
        ADD COLUMN IF NOT EXISTS stage text NOT NULL DEFAULT 'Onboarding',
        ADD COLUMN IF NOT EXISTS package_modules text[],
        ADD COLUMN IF NOT EXISTS review_on date,
        ADD COLUMN IF NOT EXISTS trial_end date,
        ADD COLUMN IF NOT EXISTS access_digest text`,
      sql`CREATE UNIQUE INDEX IF NOT EXISTS portal_client_access ON portal_client_profiles(scope,access_digest) WHERE access_digest IS NOT NULL`,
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
  const rows =
    await sql`SELECT id,settings,origin,revision,archived,stage,package_modules,access_digest IS NOT NULL AS linked,to_char(trial_end,'YYYY-MM-DD') AS ends,to_char(review_on,'YYYY-MM-DD') AS review FROM portal_client_profiles
 WHERE scope=${scope} AND owner_id=${owner} ORDER BY archived,lower(settings->>'name'),id`;
  return rows.map((row) => ({
    id: String(row.id),
    company: parseCompany(row.settings) as Company,
    origin: portalOrigin(row.origin) ?? '',
    revision: Number(row.revision),
    stage: row.stage as Stage,
    modules: parseModules(row.package_modules),
    linked: Boolean(row.linked),
    ends: String(row.ends ?? ''),
    review: String(row.review ?? ''),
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
    if (action === 'link') {
      const digest = field('digest');
      if (!/^[a-f0-9]{64}$/.test(digest) || field('confirm') !== 'yes') return 'invalidLink';
      const rows = await sql`UPDATE portal_client_profiles SET access_digest=${digest},revision=revision+1
        WHERE scope=${scope} AND owner_id=${owner} AND id=${id} AND revision=${revision}
        AND origin<>'' AND NOT archived RETURNING id`;
      return rows.length ? 'linked' : 'stale';
    }
    if (action === 'subscription') {
      const stage = field('stage');
      const ends = stage === 'Trial' ? field('ends') : '';
      if (stage === 'Trial' && !trialDate(ends)) return 'invalidTrial';
      const modules = parseModules(data.getAll('module'));
      const review = field('review');
      if (
        !stages.some((value) => value === stage) ||
        !modules ||
        revision < 1 ||
        (review &&
          (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(review) ||
            !Number.isFinite(Date.parse(review)) ||
            new Date(review).toISOString().slice(0, 10) !== review))
      )
        return 'invalidPlan';
      const rows =
        await sql`UPDATE portal_client_profiles SET stage=${stage},trial_end=${ends || null}::date,package_modules=${modules}::text[],
        review_on=${review || null}::date, revision=revision+1
        WHERE scope=${scope} AND owner_id=${owner} AND id=${id} AND revision=${revision} AND NOT archived RETURNING id`;
      return rows.length ? 'saved' : 'stale';
    }
    if (action === 'archive' || action === 'restore') {
      const rows =
        await sql`UPDATE portal_client_profiles SET archived=${action === 'archive'},revision=revision+1
 WHERE scope=${scope} AND owner_id=${owner} AND id=${id} AND revision=${revision} AND archived=${action === 'restore'} RETURNING id`;
      return rows.length ? 'saved' : 'stale';
    }
    const company = parseCompany(Object.fromEntries(data));
    const origin = portalOrigin(field('origin'));
    if(action==='wizard'){
      const modules = parseModules(data.getAll('module'));
      if(revision!==0||!company||!origin||!modules)return 'invalid';
      await sql`INSERT INTO portal_client_profiles(scope,owner_id,id,settings,origin,package_modules)
        VALUES(${scope},${owner},${id},${JSON.stringify(company)}::jsonb,${origin},${modules}::text[])`;
      return 'saved';
    }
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
