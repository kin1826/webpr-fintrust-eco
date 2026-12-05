// A single-page, ASCII PDF using the standard Helvetica fonts. The template
// supplies plain text while this module controls layout and PDF encoding.
function literal(value) {
  return value.normalize('NFD').replace(/\p{Mark}/gu, '').replace(/[Đđ]/g, 'd')
    .replace(/[^\x20-\x7e]/g, ' ').replace(/[\\()]/g, '\\$&');
}

export function renderReportPdf({ title, sections, footer }) {
  const commands = [
    '0.07 0.15 0.25 rg 0 714 612 78 re f',
    '1 1 1 rg'
  ];
  const text = (x, y, font, size, value) => commands.push(
    `BT /${font} ${size} Tf ${x} ${y} Td (${literal(value)}) Tj ET`
  );
  text(45, 747, 'F2', 21, title);
  let y = 675;
  for (const { heading, lines } of sections) {
    commands.push('0.08 0.37 0.42 rg');
    text(45, y, 'F2', 12, heading);
    y -= 23;
    commands.push('0.07 0.15 0.25 rg');
    for (const line of lines) {
      const wrapped = line.match(/.{1,78}(?:\s|$)|\S{1,78}/g) || [''];
      for (const part of wrapped) {
        if (y < 70) throw new Error('Report text exceeds the demo template page');
        text(45, y, 'F1', 11, part.trim());
        y -= 18;
      }
    }
    y -= 28;
  }
  commands.push('0.08 0.37 0.42 rg');
  text(45, 44, 'F2', 9, footer);

  const stream = commands.join('\n') + '\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`
  ];
  let pdf = '%PDF-1.4\n';
  const entries = ['0000000000 65535 f \n'];
  for (const [index, object] of objects.entries()) {
    entries.push(`${String(Buffer.byteLength(pdf)).padStart(10, '0')} 00000 n \n`);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const offset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${entries.length}\n${entries.join('')}trailer\n<< /Size ${entries.length} /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`;
  return Buffer.from(pdf);
}
