'use server';

import { redirect } from 'next/navigation';
import { getHrActor, getHrPerson } from '@/lib/hrAccess';
import { documentDatabase } from '@/lib/hrDocumentDb';
import { googleDocumentId, googleDocumentsConfigured, copyGoogleTemplate, exportGoogleDocument } from '@/lib/hrDocumentGoogle';
import { appendSigningAudit, documentHash, validateDocument, MAX_DOCUMENT_BYTES, SIGNING_CONSENT, EMPLOYER_CONSENT, type DocumentSignature } from '@/lib/hrDocumentPdf';
import { formId, textField } from '@/lib/peopleDevelopmentDb';
import { verifyPassword } from '@/lib/password';
import { userCanAccessPortal, normalizePortalAccess } from '@/lib/portalAccess';

const path = '/hr/documents';
const result = (message: string, id?: number) => redirect(`${path}?result=${message}${id ? `&issue=${id}` : ''}`);
async function director() { const actor = await getHrActor(); if (!actor?.isDirector) redirect('/hr'); return actor; }

export async function saveTemplate(form: FormData) {
  const actor = await director();
  const title = textField(form, 'title'), category = textField(form, 'category'), googleId = googleDocumentId(textField(form, 'googleUrl'));
  if (!title || title.length > 120 || !category || category.length > 60 || !googleId) return result('invalid');
  const sql = await documentDatabase();
  const id = formId(textField(form, 'template'));
  if (id) await sql`UPDATE hr_document_templates SET title=${title},category=${category},google_id=${googleId},updated_at=now() WHERE id=${id} AND NOT archived`;
  else await sql`INSERT INTO hr_document_templates(title,category,google_id,created_by) VALUES(${title},${category},${googleId},${actor.id})`;
  result('template-saved');
}

export async function archiveTemplate(form: FormData) {
  await director(); const id = formId(textField(form, 'template')); if (!id) return result('invalid');
  const sql = await documentDatabase(); await sql`UPDATE hr_document_templates SET archived=true,updated_at=now() WHERE id=${id}`;
  result('template-archived');
}

export async function prepareDraft(form: FormData) {
  const actor = await director();
  const personId = formId(textField(form, 'person')), templateId = formId(textField(form, 'template'));
  const title = textField(form, 'title');
  if (!personId || !title || title.length > 120) return result('invalid');
  const person = await getHrPerson(actor, personId);
  if (!person?.user_id || person.archived_at) return result('invalid');
  const sql = await documentDatabase();
  let googleId: string | null = null;
  if (templateId) {
    const [template] = await sql`SELECT google_id FROM hr_document_templates WHERE id=${templateId} AND NOT archived`;
    if (!template) return result('invalid');
    if (googleDocumentsConfigured()) {
      try { googleId = await copyGoogleTemplate(template.google_id, `${title} - ${person.name}`); }
      catch { return result('google-error'); }
    }
  }
  const [draft] = await sql`INSERT INTO hr_document_issues(template_id,person_id,title,google_id,created_by) VALUES(${templateId},${personId},${title},${googleId},${actor.id}) RETURNING id`;
  result('draft-created', draft.id);
}

export async function saveSnapshot(form: FormData) {
  await director();
  const id = formId(textField(form, 'issue')), version = formId(textField(form, 'version'));
  if (!id || !version) return result('invalid');
  const sql = await documentDatabase();
  const [draft] = await sql`SELECT google_id FROM hr_document_issues WHERE id=${id} AND version=${version} AND status='draft'`;
  if (!draft) return result('changed', id);
  const supplied = textField(form, 'googleUrl');
  const googleId = supplied ? googleDocumentId(supplied) : draft.google_id;
  if (supplied && !googleId) return result('invalid', id);
  let bytes: Buffer | undefined;
  let hash: string | undefined;
  try {
    const upload = form.get('pdf');
    if (upload instanceof File && upload.size) {
      if (upload.size > MAX_DOCUMENT_BYTES) throw new Error('size');
      bytes = Buffer.from(await upload.arrayBuffer());
    } else if (form.get('intent') === 'export' && googleId && googleDocumentsConfigured()) bytes = await exportGoogleDocument(googleId);
    if (bytes) hash = await validateDocument(bytes);
  } catch { return result('pdf-error', id); }
  if (!bytes && !supplied) return result('invalid', id);
  const rows = await sql`UPDATE hr_document_issues SET google_id=${googleId},
    original_pdf=CASE WHEN ${Boolean(bytes)} THEN decode(${bytes?.toString('base64') ?? ''},'base64') WHEN google_id IS DISTINCT FROM ${googleId} THEN NULL ELSE original_pdf END,
    original_hash=CASE WHEN ${Boolean(bytes)} THEN ${hash ?? null} WHEN google_id IS DISTINCT FROM ${googleId} THEN NULL ELSE original_hash END,version=version+1
    WHERE id=${id} AND status='draft' AND version=${version} RETURNING id`;
  result(rows.length ? 'snapshot-saved' : 'changed', id);
}

async function signature(userId: number, form: FormData, consent: string): Promise<DocumentSignature | null> {
  const name = textField(form, 'signature'), password = String(form.get('password') ?? '');
  if (!name || name.length > 100 || !password || password.length > 500 || form.get('consent') !== 'on') return null;
  const sql = await documentDatabase();
  const [user] = await sql`SELECT email,password FROM users WHERE id=${userId} AND isactive`;
  if (!user || !await verifyPassword(password, user.password)) return null;
  return { userId, account: user.email, name, at: new Date().toISOString(), consent };
}

export async function issueDocument(form: FormData) {
  const actor = await director();
  const id = formId(textField(form, 'issue')), version = formId(textField(form, 'version')), hash = textField(form, 'hash');
  if (!id || !version || !/^[a-f0-9]{64}$/.test(hash) || form.get('reviewed') !== 'on') return result('invalid', id ?? undefined);
  const employer = form.get('employerSign') === 'on' ? await signature(actor.id, form, EMPLOYER_CONSENT) : null;
  if (form.get('employerSign') === 'on' && !employer) return result('signature-error', id);
  const sql = await documentDatabase();
  const [recipient] = await sql`SELECT p.user_id,p.name,u.role,u.portalaccess FROM hr_document_issues d JOIN hr_people p ON p.id=d.person_id JOIN users u ON u.id=p.user_id WHERE d.id=${id} AND p.archived_at IS NULL AND u.isactive`;
  if (!recipient || recipient.role === 'manager' || (recipient.role !== 'super_admin' && !userCanAccessPortal(normalizePortalAccess(recipient.portalaccess), 'hr'))) return result('recipient-error', id);
  // Issuing fixes the recipient, source fingerprint and optional employer signature together.
  const rows = await sql`UPDATE hr_document_issues d SET status='issued',issued_at=now(),issued_by=${actor.id},issuer_name=${actor.name},recipient_user_id=${recipient.user_id},recipient_name=${recipient.name},employer_signature=${JSON.stringify(employer)}::jsonb,version=version+1
    FROM hr_people p JOIN users u ON u.id=p.user_id WHERE d.id=${id} AND d.person_id=p.id AND p.archived_at IS NULL AND u.isactive AND p.user_id=${recipient.user_id} AND d.status='draft' AND d.version=${version} AND d.original_hash=${hash} AND d.original_pdf IS NOT NULL RETURNING d.id`;
  result(rows.length ? 'issued' : 'changed', id);
}

export async function signDocument(form: FormData) {
  const actor = await getHrActor();
  if (!actor?.personId) redirect('/hr');
  const id = formId(textField(form, 'issue')), hash = textField(form, 'hash');
  if (!id || !/^[a-f0-9]{64}$/.test(hash) || form.get('reviewed') !== 'on') return result('invalid', id ?? undefined);
  const sql = await documentDatabase();
  const [issue] = await sql`SELECT d.*, encode(d.original_pdf,'base64') AS source FROM hr_document_issues d JOIN hr_people p ON p.id=d.person_id
    WHERE d.id=${id} AND d.status='issued' AND d.recipient_user_id=${actor.id} AND p.id=${actor.personId} AND p.user_id=${actor.id} AND p.archived_at IS NULL AND d.original_hash=${hash}`;
  if (!issue) return result('changed', id);
  const employeeSignature = await signature(actor.id, form, SIGNING_CONSENT);
  if (!employeeSignature) return result('signature-error', id);
  let signed: Uint8Array;
  try {
    signed = await appendSigningAudit(Buffer.from(issue.source,'base64'), { id, title: issue.title, employee: issue.recipient_name, issuer: issue.issuer_name, issuerId: issue.issued_by, issuedAt: new Date(issue.issued_at).toISOString(), originalHash: hash, employer: issue.employer_signature, employeeSignature });
  } catch { return result('pdf-error', id); }
  const encoded = Buffer.from(signed).toString('base64');
  // The guarded update and employee-file copy are atomic; repeated signing cannot produce a second file.
  const rows = await sql`WITH completed AS (
    UPDATE hr_document_issues d SET status='signed',employee_signature=${JSON.stringify(employeeSignature)}::jsonb,signed_pdf=decode(${encoded},'base64'),signed_hash=${documentHash(signed)},signed_at=${employeeSignature.at}::timestamptz,version=version+1
    FROM hr_people p WHERE d.id=${id} AND d.status='issued' AND d.original_hash=${hash} AND d.recipient_user_id=${actor.id} AND d.person_id=p.id AND p.user_id=${actor.id} AND p.archived_at IS NULL RETURNING d.id,d.person_id,d.title
  ), record AS (
    INSERT INTO hr_records(person_id,kind,title,status,notes,employee_visible) SELECT person_id,'document',title,'published','Signed in HR portal; authoritative signed copy under Documents & Signatures.',true FROM completed RETURNING id,person_id
  ), attachment AS (
    INSERT INTO hr_files(record_id,contents,employee_visible) SELECT id,decode(${encoded},'base64'),true FROM record RETURNING record_id
  ), event AS (
    INSERT INTO hr_events(person_id,record_id,actor,event) SELECT person_id,id,${actor.id},'Electronic signature completed' FROM record RETURNING record_id
   ) SELECT id FROM completed`;
  result(rows.length ? 'signed' : 'changed', id);
}

export async function voidDocument(form: FormData) {
  const actor = await director(); const id = formId(textField(form,'issue'));
  if (!id || form.get('confirm') !== 'on') return result('invalid');
  const sql = await documentDatabase(); const rows = await sql`UPDATE hr_document_issues SET status='void',voided_at=now(),voided_by=${actor.id},version=version+1 WHERE id=${id} AND status IN ('draft','issued') RETURNING id`;
  result(rows.length ? 'voided' : 'changed', id);
}
