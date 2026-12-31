import PDFDocument from 'pdfkit';
import type { PayWeek } from '@/lib/payWeek';
const headers = [
  'Employee',
  'Worked h',
  'Work €',
  'Leave h',
  'Leave €',
  'Public hol €',
  'Sick €',
  'Other €',
  'Gross €',
  'Expenses €',
];
function table(report: PayWeek) {
  const totals = Array(9).fill(0);
  const rows = report.rows.map((r) => {
    const values = [
      r.minutes,
      r.worked,
      r.leaveUnits,
      r.leave,
      r.holiday,
      r.sick,
      r.extra,
      r.gross,
      r.expenses,
    ];
    values.forEach((value, i) => (totals[i] += value));
    return { name: r.name, values, notes: r.notes, id: r.id };
  });
  return [...rows, { name: 'Total', values: totals, notes: [], id: 0 }].map((r) => ({
    ...r,
    cells: [r.name, ...r.values.map((n, i) => (n / (i === 0 ? 60 : 100)).toFixed(2))],
  }));
}
function safe(s: string) {
  const value = s.replace(/[\x00-\x1f]/g, ' ');
  return '"' + (/^\s*[=+@-]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"';
}
export function csvReport(report: PayWeek) {
  const lines = [['Week starting', 'Stores', 'Employee ID', ...headers, 'Breakdown']];
  for (const r of table(report))
    lines.push([
      report.weekStart,
      report.locations.map((s) => s.name).join(' / '),
      String(r.id || ''),
      ...r.cells,
      r.notes.join(' | '),
    ]);
  return '\uFEFF' + lines.map((row) => row.map(safe).join(',')).join('\r\n');
}
export async function pdfReport(report: PayWeek, company: string) {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30, autoFirstPage: false });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  let y = 0,
    page = 0;
  const width = 778;
  const clean = (s: string) =>
    Array.from(s)
      .map((c) =>
        c.codePointAt(0)! > 255 && !'€–—’'.includes(c) ? '\\u{' + c.codePointAt(0)!.toString(16) + '}' : c,
      )
      .join('');
  function cells(row: string[], bold: boolean) {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9);
    const height = Math.max(24, doc.heightOfString(clean(row[0]), { width: 156 }) + 10);
    if (y + height > 545) heading();
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9);
    if (bold) doc.rect(30, y, width, height).fill('#ede9fe');
    row.forEach((s, i) =>
      doc.fillColor('#241737').text(clean(s), i === 0 ? 34 : 195 + (i - 1) * 68, y + 6, {
        width: i === 0 ? 156 : 65,
        align: i === 0 ? 'left' : 'right',
      }),
    );
    y += height;
  }
  function heading() {
    doc.addPage();
    page++;
    doc
      .font('Helvetica-Bold')
      .fontSize(16)
      .fillColor('#341d52')
      .text(clean(company) + '   /   Weekly payroll', 30, 29, { width: 675 });
    doc
      .font('Helvetica')
      .fontSize(10)
      .text('Page ' + page, 730, 32, { width: 75, align: 'right' });
    doc.text(
      clean(
        report.weekStart +
          ' – ' +
          report.weekEnd +
          '     ' +
          report.locations.map((s) => s.name).join('  ·  '),
      ),
      30,
      55,
      { width },
    );
    y = doc.y + 12;
    cells(headers, true);
  }
  heading();
  for (const r of table(report)) {
    if (y + 52 > 545) heading();
    cells(r.cells, !r.id);
    doc.font('Helvetica').fontSize(8).fillColor('#475569');
    for (const note of r.notes) {
      const line = clean(note);
      const height = doc.heightOfString(line, { width: 755 }) + 3;
      if (y + height > 545) {
        heading();
        cells([r.name + ' (continued)'], false);
        doc.font('Helvetica').fontSize(8);
      }
      doc.text(line, 39, y, { width: 755 });
      y += height;
    }
    y += 6;
    doc
      .moveTo(30, y - 3)
      .lineTo(808, y - 3)
      .strokeColor('#ded8ea')
      .stroke();
  }
  if (y + 20 > 550) heading();
  doc
    .font('Helvetica')
    .fontSize(9)
    .text(
      'Expenses are shown separately from gross pay. Hours are displayed to two decimals. Work pay uses approved minutes at each shift rate.',
      30,
      y + 4,
      { width },
    );
  doc.end();
  return done;
}
