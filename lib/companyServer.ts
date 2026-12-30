import 'server-only';
import { cache } from 'react';
import { dedicated, scope, workspaceConnection } from './workspaceDb';
import { clientDefaults, defaults, parseCompany, type Company } from './company';

export { scope } from './workspaceDb';
import { readModules } from './moduleSettings';

export const getModules = cache(readModules);

let ready: Promise<unknown> | undefined;

async function database() {
  const { sql } = await workspaceConnection();
  ready ??= sql`CREATE TABLE IF NOT EXISTS portal_company (
    scope text PRIMARY KEY, settings jsonb NOT NULL, revision integer NOT NULL
  )`.catch(error => {
    ready = undefined;
    throw error;
  });
  await ready;
  return sql;
}

export const getCompany = cache(async () => {
  try {
    const sql = await database();
    const { initial } = await workspaceConnection();
    const [row] = await sql`SELECT settings, revision FROM portal_company WHERE scope = ${scope}`;
    return { company: parseCompany(row?.settings || {}) ?? initial, initial, revision: Number(row?.revision ?? 0) };
  } catch {
    const initial = dedicated ? clientDefaults : defaults;
    return { company: initial, initial, revision: -1 };
  }
});

export async function saveCompany(company: Company, revision: number) {
  const sql = await database();
  const data = JSON.stringify(company);
  const rows = revision === 0
    ? await sql`INSERT INTO portal_company VALUES (${scope}, ${data}::jsonb, 1)
        ON CONFLICT DO NOTHING RETURNING revision`
    : await sql`UPDATE portal_company SET settings = ${data}::jsonb, revision = revision + 1
        WHERE scope = ${scope} AND revision = ${revision} RETURNING revision`;
  return rows.length === 1;
}
