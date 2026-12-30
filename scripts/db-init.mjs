import { baseSchema } from './base-schema.mjs';
import { neon } from '@neondatabase/serverless';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required');
}

const sql = neon(process.env.DATABASE_URL);

async function main() {
  await sql.transaction(baseSchema(sql));
  await sql`INSERT INTO stores (name, budget) VALUES ('Warehouse', 10000) ON CONFLICT (name) DO NOTHING`;
  console.log('Schema initialized.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
