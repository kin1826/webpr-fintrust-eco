/**
 * Pure minimal valid PDF 1.4 generator for Phase 06 simulated reports.
 * Produces an authentic %PDF-1.4 document with Helvetica text lines
 * so browser PDF viewers can preview it inline and downloads save a real PDF.
 */

function toAsciiSafe(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export interface SimulatedPdfReportContent {
  applicationId: string;
  reportId: string;
  reportVersion: string;
  modelVersion: string;
  generatedAt: string;
  organizationName: string;
  packageName: string;
  packageVersionId: string;
  borrowerName: string;
  amountVnd: number;
  termMonths: number;
  score: number | null;
  components: {
    D: number | null;
    A: number | null;
    R: number | null;
    I: number | null;
  } | null;
  summary: string;
}

export function buildSimulatedReportPdfBytes(
  content: SimulatedPdfReportContent,
): Uint8Array {
  const lines = [
    'FINTRUST - BAO CAO THAM DINH MO PHONG (SIMULATED DEMO)',
    '======================================================',
    `Ma ho so (Application ID): ${content.applicationId}`,
    `Ma bao cao (Report ID):    ${content.reportId}`,
    `Phien ban bao cao:         ${content.reportVersion}`,
    `Mo hinh phan tich:         ${content.modelVersion}`,
    `Ngay lap:                  ${content.generatedAt}`,
    '------------------------------------------------------',
    `To chuc cho vay:           ${content.organizationName}`,
    `Goi vay:                   ${content.packageName}`,
    `Phien ban goi vay:         ${content.packageVersionId}`,
    `Nguoi vay (mo phong):      ${content.borrowerName}`,
    `So tien de nghi:           ${content.amountVnd.toLocaleString('en-US')} VND`,
    `Ky han:                    ${content.termMonths} thang`,
    '------------------------------------------------------',
    `Diem tong hop (0-100):     ${content.score !== null ? content.score : 'Chua co (cho bang diem)'}`,
    content.components
      ? `Thanh phan D/A/R/I:        D=${content.components.D ?? '-'} | A=${content.components.A ?? '-'} | R=${content.components.R ?? '-'} | I=${content.components.I ?? '-'}`
      : 'Thanh phan D/A/R/I:        Khong kha dung',
    '------------------------------------------------------',
    'Tom tat phan tich mo phong:',
    ...chunkLine(content.summary, 76),
    '------------------------------------------------------',
    'Luu y: Tai lieu nay dung cho muc dich mo phong FinTrust v0.2.',
  ];

  return buildSinglePagePdf(lines);
}

export interface SimulatedLoanApplicationPdfContent {
  applicationId: string;
  packageName: string;
  packageVersionId: string;
  amountVnd: number;
  termMonths: number;
}

export function buildSimulatedLoanApplicationPdfBytes(
  content: SimulatedLoanApplicationPdfContent,
): Uint8Array {
  return buildSinglePagePdf([
    'FINTRUST - HO SO DE NGHI VAY (FIXTURE)',
    '=======================================',
    `Ma ho so (Application ID): ${content.applicationId}`,
    `Goi vay:                   ${content.packageName}`,
    `Phien ban goi vay:         ${content.packageVersionId}`,
    `So tien de nghi:           ${content.amountVnd.toLocaleString('en-US')} VND`,
    `Ky han:                    ${content.termMonths} thang`,
    '---------------------------------------',
    'Tai lieu minh hoa duoc tao tu fixture cua Web.',
    'Du lieu chi tiet cua ho so duoc Backend quan ly va phan quyen.',
  ]);
}

function buildSinglePagePdf(lines: string[]): Uint8Array {

  const textOps = [
    'BT',
    '/F1 10 Tf',
    '42 790 Td',
    '14 TL',
    ...lines.map((line, index) => {
      const safe = toAsciiSafe(line);
      return index === 0 ? `(${safe}) Tj` : `T* (${safe}) Tj`;
    }),
    'ET',
  ].join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${textOps.length} >>\nstream\n${textOps}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}

function chunkLine(text: string, maxLen: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxLen) {
      current += ` ${w}`;
    } else {
      out.push(current);
      current = w;
    }
  }
  if (current) out.push(current);
  return out.length ? out : ['(Khong co tom tat)'];
}
