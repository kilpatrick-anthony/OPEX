import { verifyClient } from './verify-client.mjs';
import { readFile } from 'node:fs/promises';
import { neon } from '@neondatabase/serverless';
import bcrypt from 'bcryptjs';
import { baseSchema } from './base-schema.mjs';
import { clientIdentity, parseCompany, parseModules, setupLocations } from '../lib/company.ts';

async function main() {
  const { CLIENT_PROFILE_ID, CLIENT_DATABASE_URL, NEXTAUTH_URL, FIRST_ADMIN_PASSWORD } = process.env;
  const identity = clientIdentity(CLIENT_PROFILE_ID || '', NEXTAUTH_URL || '');
  if (!identity || !CLIENT_DATABASE_URL || process.env.DATABASE_URL) {
    throw Error('Use a dedicated CLIENT_DATABASE_URL, CLIENT_PROFILE_ID and HTTPS NEXTAUTH_URL. Unset DATABASE_URL.');
  }
  if (!FIRST_ADMIN_PASSWORD || FIRST_ADMIN_PASSWORD.length < 16 || Buffer.byteLength(FIRST_ADMIN_PASSWORD) > 72) {
    throw Error('Set FIRST_ADMIN_PASSWORD to at least 16 characters, up to 72 bytes.');
  }
  const kit = JSON.parse(await readFile(process.argv[2], 'utf8'));
  const modules = kit?.modules === undefined ? ['hr','opex','oaker'] : parseModules(kit.modules);
  const company = parseCompany(kit?.brand);
  const stores = typeof kit?.locations === 'string' && setupLocations(kit.locations);
  const name = typeof kit?.adminName === 'string' && kit.adminName.trim();
  const email = typeof kit?.email === 'string' && kit.email.trim().toLowerCase();
  if (kit.version !== 1 || kit.id !== identity.id || kit.origin !== identity.origin || !company || !modules ||
      !stores || !name || name.length > 100 || !email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw Error('Check the setup file, profile ID, portal address, administrator and locations.');
  }
  const password = await bcrypt.hash(FIRST_ADMIN_PASSWORD, 12);
  const sql = neon(CLIENT_DATABASE_URL);
  await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431979)`,
    sql`DO $$ BEGIN
      IF current_schema() IS DISTINCT FROM 'public' OR EXISTS (
        SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
        AND c.relkind IN ('r','p','v','m','f')
      ) THEN RAISE EXCEPTION 'client_database_occupied'; END IF;
    END $$`,
    sql`CREATE TABLE public.portal_identity(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
      profile_id uuid NOT NULL, origin text NOT NULL, brand jsonb NOT NULL, modules text[] NOT NULL)`,
    sql`INSERT INTO public.portal_identity(profile_id,origin,brand,modules) VALUES
      (${identity.id},${identity.origin},${JSON.stringify(company)}::jsonb,${modules}::text[])`,
    ...baseSchema(sql),
    sql`ALTER TABLE users ADD COLUMN portalaccess text NOT NULL DEFAULT 'opex,oaker'`,
    sql`ALTER TABLE stores ADD COLUMN isactive boolean NOT NULL DEFAULT true`,
    sql`INSERT INTO users(name,email,password,role,portalaccess)
        VALUES (${name},${email},${password},'super_admin','opex,oaker,hr,recruitment')`,
    sql`INSERT INTO stores(name) SELECT unnest(${stores}::text[])`,
  ]);
  const issues = await verifyClient({...kit, modules}, process.env, neon).catch(() => ['Could not read the initial database.']);
  if (issues.length) {
    console.error('Database created. Clear FIRST_ADMIN_PASSWORD and check configuration before sign-in. Do not rerun setup.', ...issues);
    process.exitCode = 1;
    return;
  }
  console.log(`Created and verified ${stores.length} locations and one administrator for ${identity.origin}. Remove FIRST_ADMIN_PASSWORD from your environment.`);
}
main().catch(error => {
  if (error.message.includes('client_database_occupied')) console.error('Setup refused. Use an empty database with the public schema.');
  else if (/^(Use a dedicated|Set FIRST_ADMIN|Check the setup)/.test(error.message)) console.error(error.message);
  else console.error('Setup failed. Check the setup file and database connection, then verify the database state.');
  process.exitCode = 1;
});

