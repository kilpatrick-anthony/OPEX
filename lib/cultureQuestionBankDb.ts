import 'server-only';
import { getCompany } from '@/lib/companyServer';
import { staffPrompt } from '@/lib/staffBrand';


import { developmentDatabase } from '@/lib/peopleDevelopmentDb';
import { culturePrompts, cultureQuestions } from '@/lib/peopleDevelopment';
import type { CultureBankInput, CultureBankQuestion } from '@/lib/cultureQuestionBank';

let ready: Promise<unknown> | undefined;
export async function cultureBankDatabase() {
  const sql = await developmentDatabase();
  ready ??= sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431907)`,
    sql`CREATE TABLE IF NOT EXISTS hr_culture_question_bank (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      topic text NOT NULL,
      question text NOT NULL,
      kind text NOT NULL CHECK (kind IN ('rating','comment')),
      archived boolean NOT NULL DEFAULT false,
      version integer NOT NULL DEFAULT 1
    )`,
    sql`CREATE UNIQUE INDEX IF NOT EXISTS hr_culture_bank_content ON hr_culture_question_bank
      (kind,(CASE WHEN kind='rating' THEN lower(topic) ELSE '' END),lower(question))`,
    sql`CREATE TABLE IF NOT EXISTS hr_culture_generation_quota (
      actor_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      day date NOT NULL,
      requests integer NOT NULL CHECK (requests BETWEEN 1 AND 20)
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_culture_question_bank_seed (
      id boolean PRIMARY KEY CHECK (id)
    )`,
    sql`WITH first_seed AS (
      INSERT INTO hr_culture_question_bank_seed (id) VALUES (true) ON CONFLICT DO NOTHING RETURNING id
    )
    INSERT INTO hr_culture_question_bank (topic,question,kind)
      SELECT topic,question,kind FROM jsonb_to_recordset(${JSON.stringify([
        ...cultureQuestions.map(([topic,question]) => ({ topic, question, kind: 'rating' })),
        ...culturePrompts.map((question) => ({ topic:'General feedback', question, kind:'comment' })),
      ])}::jsonb) AS item(topic text,question text,kind text)
      WHERE EXISTS (SELECT 1 FROM first_seed) ON CONFLICT DO NOTHING`,
  ]).catch((error) => { ready = undefined; throw error; });
  await ready;
  return sql;
}

export async function listCultureBank(includeArchived = false): Promise<CultureBankQuestion[]> {
  const sql = await cultureBankDatabase();
  const { company } = await getCompany();
  const rows = await sql`SELECT id,topic,question,kind,archived,version FROM hr_culture_question_bank
    WHERE ${includeArchived} OR NOT archived ORDER BY archived,lower(topic),kind,id` as CultureBankQuestion[];
  return rows.map(row=>({...row,question:staffPrompt(row.question,company.name)}));
}

export async function insertCultureBank(items: CultureBankInput[]) {
  const sql = await cultureBankDatabase();
  return await sql`INSERT INTO hr_culture_question_bank (topic,question,kind)
    SELECT topic,question,kind FROM jsonb_to_recordset(${JSON.stringify(items)}::jsonb) AS item(topic text,question text,kind text)
    ON CONFLICT DO NOTHING RETURNING id`;
}
