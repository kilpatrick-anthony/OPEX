import 'server-only';
import { sign } from 'node:crypto';
import { MAX_DOCUMENT_BYTES } from './hrDocumentPdf';

export function googleDocumentId(value: string) {
  if (!value) return null;
  const match = value.match(/^https:\/\/docs\.google\.com\/document\/d\/([\w-]{10,150})(?:\/[^\s]*)?$/);
  return match?.[1] ?? null;
}
export const googleDocumentUrl = (id: string) => `https://docs.google.com/document/d/${id}/edit`;
export const googleDocumentsConfigured = () => Boolean(process.env.HR_GOOGLE_SERVICE_ACCOUNT && process.env.HR_GOOGLE_DRAFT_FOLDER_ID);

async function token() {
  const credentials = JSON.parse(process.env.HR_GOOGLE_SERVICE_ACCOUNT || '{}');
  if (!credentials.client_email || !credentials.private_key) throw new Error('Google Docs integration is not configured.');
  const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const assertion = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: credentials.client_email, scope: 'https://www.googleapis.com/auth/drive', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
  const signed = `${assertion}.${sign('RSA-SHA256', Buffer.from(assertion), credentials.private_key).toString('base64url')}`;
  const result = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signed }), cache: 'no-store' });
  if (!result.ok) throw new Error('Google authentication failed.');
  return (await result.json()).access_token as string;
}

async function drive(path: string, options: RequestInit = {}) {
  const response = await fetch(`https://www.googleapis.com/drive/v3/${path}`, { ...options, headers: { Authorization: `Bearer ${await token()}`, ...(options.body ? { 'Content-Type': 'application/json' } : {}) }, cache: 'no-store' });
  if (!response.ok) throw new Error('Google Drive could not complete the request. Check the restricted folder and document permissions.');
  return response;
}

export async function copyGoogleTemplate(id: string, name: string) {
  const folder = process.env.HR_GOOGLE_DRAFT_FOLDER_ID;
  if (!folder || !googleDocumentsConfigured()) throw new Error('Google Docs integration is not configured.');
  const source = await (await drive(`files/${encodeURIComponent(id)}?supportsAllDrives=true&fields=mimeType`)).json();
  if (source.mimeType !== 'application/vnd.google-apps.document') throw new Error('The template must be a native Google Doc.');
  const response = await drive(`files/${encodeURIComponent(id)}/copy?supportsAllDrives=true&ignoreDefaultVisibility=true&fields=id,mimeType`, { method: 'POST', body: JSON.stringify({ name, parents: [folder] }) });
  const file = await response.json();
  if (file.mimeType !== 'application/vnd.google-apps.document') throw new Error('The template must be a native Google Doc.');
  return file.id as string;
}

export async function exportGoogleDocument(id: string) {
  const response = await drive(`files/${encodeURIComponent(id)}/export?mimeType=application%2Fpdf`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_DOCUMENT_BYTES) throw new Error('Export exceeds 2 MB.');
  return bytes;
}
