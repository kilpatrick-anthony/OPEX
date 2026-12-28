import { createHash } from 'node:crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export const MAX_DOCUMENT_BYTES = 2_000_000;
export const SIGNING_CONSENT = 'I have reviewed this exact document, agree to sign it electronically and intend my typed name to be my signature.';
export const EMPLOYER_CONSENT = 'I am authorised to sign for the employer and intend my typed name to be my electronic signature on this document.';
export const documentHash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

export async function validateDocument(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > MAX_DOCUMENT_BYTES || Buffer.from(bytes.subarray(0, 5)).toString() !== '%PDF-') throw new Error('Use a PDF under 2 MB.');
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  if (!pdf.getPageCount() || pdf.getPageCount() > 200) throw new Error('Use a PDF of 1–200 pages.');
  return documentHash(bytes);
}

export type DocumentSignature = { userId: number; account: string; name: string; at: string; consent: string };
export type DocumentAudit = { id: number; title: string; employee: string; issuer: string; issuerId: number; issuedAt: string; originalHash: string; employer: DocumentSignature | null; employeeSignature: DocumentSignature };

// Standard PDF fonts cannot represent every Unicode name. Escaped code points preserve the exact identity.
function printable(value: string) {
  return Array.from(value).map(char => {
    const n = char.codePointAt(0)!;
    return n >= 32 && n <= 126 || n >= 160 && n <= 255 ? char : `\\u{${n.toString(16)}}`;
  }).join('');
}

export async function appendSigningAudit(original: Uint8Array, audit: DocumentAudit) {
  if (documentHash(original) !== audit.originalHash) throw new Error('Document fingerprint mismatch.');
  const pdf = await PDFDocument.load(original, { updateMetadata: false });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([595.28, 841.89]);
  let y = 790;
  const write = (value: string, size = 10, heading = false) => {
    const face = heading ? bold : font;
    let line = '';
    const emit = () => { if (y < 42) throw new Error('Audit page overflow.'); page.drawText(line, { x: 48, y, size, font: face, color: rgb(0.17, 0.12, 0.24) }); y -= size + 5; line = ''; };
    for (const word of printable(value).split(/\s+/)) {
      if (line && face.widthOfTextAtSize(`${line} ${word}`, size) > 499) emit();
      if (line) line += ' ';
      for (const char of word) {
        if (face.widthOfTextAtSize(line + char, size) > 499) emit();
        line += char;
      }
    }
    if (line) emit();
  };
  const signer = (label: string, signature: DocumentSignature) => {
    y -= 10; write(label, 12, true);
    write(`Typed signature: ${signature.name}`); write(`Authenticated account: ${signature.account} (user ${signature.userId})`);
    write(`Signed at (UTC): ${signature.at}`); write(`Consent: ${signature.consent}`);
  };
  write('OAKBERRY | ELECTRONIC SIGNATURE AUDIT', 17, true);
  y -= 12; write(`Document: ${audit.title}`); write(`Issue ID: ${audit.id} | Recipient: ${audit.employee}`);
  write(`Issued by: ${audit.issuer} (user ${audit.issuerId})`); write(`Issued at (UTC): ${audit.issuedAt}`);
  write(`Original PDF SHA-256: ${audit.originalHash}`); write(`Original pages: ${pdf.getPageCount() - 1}`);
  if (audit.employer) signer('Employer signature', audit.employer);
  signer('Employee signature', audit.employeeSignature);
  y -= 12; write('Authentication: individual HR portal sign-in. Signature method: typed name and explicit electronic consent.');
  write('The fingerprint identifies the exact original PDF presented for signature. This page is an electronic audit record; it is not a certificate-based digital seal.');
  return await pdf.save();
}
