import 'server-only';
import { cache } from 'react';
import { workspaceSql, scope } from './workspaceDb';
import { coreChecklist } from './hrTypes';
import { parseStarterPolicy, type StarterPolicy } from './starterPolicy';

let ready: Promise<unknown> | undefined;
async function database() {
  const sql = await workspaceSql();
  ready ??= sql
    .transaction([
      sql`SELECT pg_advisory_xact_lock(56431988)`,
      sql`CREATE TABLE IF NOT EXISTS portal_starter_policy(
 scope text PRIMARY KEY, revision integer NOT NULL, settings jsonb NOT NULL,
 changed_by integer NOT NULL, changed_at timestamptz NOT NULL DEFAULT now())`,
    ])
    .catch((e) => {
      ready = undefined;
      throw e;
    });
  await ready;
  return sql;
}
export const readStarterPolicy = cache(async () => {
  const sql = await database();
  const [row] = await sql`SELECT revision,settings FROM portal_starter_policy WHERE scope=${scope}`;
  const baseline: StarterPolicy = {
    requirements: coreChecklist.filter(([kind]) => kind === 'requirement').map(([, label]) => label),
    training: coreChecklist.filter(([kind]) => kind === 'training').map(([, label]) => label),
    roles: [],
    reviewDays: null,
  };
  const policy = row ? parseStarterPolicy(row.settings) : baseline;
  if (!policy) throw Error('Invalid onboarding policy');
  return { policy, revision: Number(row?.revision ?? 0) };
});
export async function writeStarterPolicy(user: number, revision: number, input: unknown) {
  const policy = parseStarterPolicy(input);
  if (!policy || !Number.isSafeInteger(revision) || revision < 0) return 'policyInvalid';
  const sql = await database();
  const json = JSON.stringify(policy);
  const rows =
    revision === 0
      ? await sql`INSERT INTO portal_starter_policy(scope,revision,settings,changed_by)
 VALUES(${scope},1,${json}::jsonb,${user}) ON CONFLICT DO NOTHING RETURNING revision`
      : await sql`UPDATE portal_starter_policy SET revision=revision+1,settings=${json}::jsonb,changed_by=${user},changed_at=now()
 WHERE scope=${scope} AND revision=${revision} RETURNING revision`;
  return rows.length ? 'saved' : 'stale';
}
