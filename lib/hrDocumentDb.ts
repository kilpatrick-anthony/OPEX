import 'server-only';
import { hrDatabase } from './hrDb';
import type { HrActor } from './hrAccess';
import type { DocumentSignature } from './hrDocumentPdf';

let ready: Promise<unknown> | undefined;
export async function documentDatabase() {
  const sql = await hrDatabase();
  ready ??= sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431920)`,
    sql`CREATE TABLE IF NOT EXISTS hr_document_templates (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      title text NOT NULL, category text NOT NULL, google_id text NOT NULL,
      created_by integer NOT NULL REFERENCES users(id), updated_at timestamptz NOT NULL DEFAULT now(), archived boolean NOT NULL DEFAULT false
    )`,
    sql`CREATE TABLE IF NOT EXISTS hr_document_issues (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      template_id integer REFERENCES hr_document_templates(id), person_id integer NOT NULL REFERENCES hr_people(id),
      title text NOT NULL, google_id text, created_by integer NOT NULL REFERENCES users(id),
      created_at timestamptz NOT NULL DEFAULT now(), status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','issued','signed','void')),
      original_pdf bytea, original_hash text, issued_at timestamptz, issued_by integer REFERENCES users(id), issuer_name text,
      recipient_user_id integer REFERENCES users(id), recipient_name text, employer_signature jsonb,
      employee_signature jsonb, signed_pdf bytea, signed_hash text, signed_at timestamptz,
      voided_at timestamptz, voided_by integer REFERENCES users(id), version integer NOT NULL DEFAULT 1
    )`,
    sql`CREATE INDEX IF NOT EXISTS hr_document_issues_person ON hr_document_issues(person_id,status)`,
  ]).catch((error) => { ready = undefined; throw error; });
  await ready;
  return sql;
}

export type DocumentTemplate = { id: number; title: string; category: string; google_id: string; archived: boolean };
export type DocumentIssue = { id: number; title: string; person_id: number; person_name: string; google_id: string | null; template_id: number | null; status: 'draft' | 'issued' | 'signed' | 'void'; version: number; original_hash: string | null; signed_hash: string | null; issued_at: string | null; signed_at: string | null; recipient_user_id: number | null; employer_signature: DocumentSignature | null; employee_signature: DocumentSignature | null; issuer_name: string | null; issued_by: number | null; recipient_name: string | null };

export async function listDocumentIssues(actor: HrActor) {
  const sql = await documentDatabase();
  return await sql`SELECT d.id,d.title,d.person_id,p.name AS person_name,d.google_id,d.template_id,d.status,d.version,d.original_hash,d.signed_hash,
    d.issued_at::text,d.signed_at::text,d.recipient_user_id,d.employer_signature,d.employee_signature,d.issuer_name,d.issued_by,d.recipient_name
    FROM hr_document_issues d JOIN hr_people p ON p.id=d.person_id
    WHERE ${actor.isDirector} OR (p.user_id=${actor.id} AND p.archived_at IS NULL AND d.recipient_user_id=${actor.id} AND d.status IN ('issued','signed'))
    ORDER BY d.created_at DESC,d.id DESC` as DocumentIssue[];
}
