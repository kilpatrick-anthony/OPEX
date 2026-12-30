import PDFDocument from 'pdfkit';
import { getHrActor } from '@/lib/hrAccess';
import { formId } from '@/lib/peopleDevelopmentDb';
import { certificates } from '@/lib/hrAcademy';

export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  const actor = await getHrActor();
  const id = formId(new URL(request.url).searchParams.get('id'));
  const [record] = actor && id ? await certificates(actor, id) : [];
  if (!record) return new Response(null, { status: 404 });
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0 });
  const chunks: Buffer[] = [];
  const output = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const width = doc.page.width;
  doc
    .rect(24, 24, width - 48, doc.page.height - 48)
    .lineWidth(2)
    .stroke('#243554');
  function line(value: string, y: number, size: number, bold = false) {
    const text = value.replace(/\s+/g, ' ').trim();
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size);
    while (doc.widthOfString(text) > width - 120 && size > 8) doc.fontSize(--size);
    doc.fillColor(bold ? '#243554' : '#435873').text(text, 60, y, { align: 'center', width: width - 120 });
  }
  line(record.issuer, 62, 20, true);
  line('Certificate of completion', 118, 37, true);
  line('Internal staff training', 175, 14);
  line(record.learner, 230, 30, true);
  line('completed the course and passed the assessment', 278, 15);
  line(record.title, 319, 24, true);
  line('Score ' + record.score + '/' + record.score, 375, 14);
  line(
    'Completed ' +
      record.completed +
      '   |   ' +
      (record.expires ? 'Renew by ' + record.expires : 'No expiry'),
    425,
    15,
  );
  line('Training Academy   /   Certificate #' + record.id, 505, 12);
  doc.end();
  return new Response(new Uint8Array(await output), {
    headers: {
      'Content-Type': 'application/pdf',
      'Cache-Control': 'private, no-store',
      'Content-Disposition': `attachment; filename="training-${id}.pdf"`,
    },
  });
}
