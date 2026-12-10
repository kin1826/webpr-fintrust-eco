import { deflateRawSync, crc32 } from 'node:zlib';
import { fail, first, operatorRoles, tenant, uuid } from './phase04-db.mjs';
import { applicationQuery } from './application-access-v02.mjs';

const businessDay = /^\d{4}-\d{2}-\d{2}$/;
const text = value => String(value ?? '');

function parseRange(url) {
  const from = url.get('from');
  const to = url.get('to');
  if (!from || !to || !businessDay.test(from) || !businessDay.test(to)) {
    fail(422, 'VALIDATION', 'Cần khoảng ngày from/to theo định dạng YYYY-MM-DD.');
  }
  const fromDate = new Date(`${from}T00:00:00.000Z`);
  const toDate = new Date(`${to}T00:00:00.000Z`);
  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())
    || fromDate.toISOString().slice(0, 10) !== from || toDate.toISOString().slice(0, 10) !== to) {
    fail(422, 'VALIDATION', 'Khoảng ngày không hợp lệ.');
  }
  if (fromDate >= toDate) fail(422, 'VALIDATION', 'Ngày bắt đầu phải trước ngày kết thúc.');
  return { from, to };
}

async function scopeFor(pool, session, url) {
  if (session.role === 'PLATFORM_ADMIN') {
    const organizationId = url.get('organizationId') ?? null;
    if (organizationId !== null && !uuid(organizationId)) fail(422, 'VALIDATION', 'organizationId không hợp lệ.');
    return { organizationId, audience: 'admin' };
  }
  const actor = await tenant(pool, session, operatorRoles);
  return { organizationId: actor.id, audience: 'lender' };
}

async function metrics(pool, organizationId, from, to) {
  const values = organizationId ? [organizationId, from, to] : [from, to];
  const date1 = organizationId ? '$2::date' : '$1::date';
  const date2 = organizationId ? '$3::date' : '$2::date';
  const org = alias => (organizationId ? `${alias}.organization_id=$1` : 'true');

  const counts = await pool.query(`SELECT status,count(*)::int AS count
    FROM (${applicationQuery}) g
    WHERE ${org('g')}
      AND (g.submitted_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date >= ${date1}
      AND (g.submitted_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date < ${date2}
    GROUP BY status ORDER BY status`, values);

  const byStatus = Object.fromEntries(counts.rows.map(row => [row.status, row.count]));
  const total = counts.rows.reduce((sum, row) => sum + row.count, 0);

  const payouts = await first(pool, `SELECT count(*)::int AS count,coalesce(sum(p.amount_vnd),0)::bigint AS amount
    FROM fintrust.lending_payouts p JOIN fintrust.applications a ON a.id=p.application_id
    WHERE ${org('a')} AND p.status='SUCCESS'
      AND (p.confirmed_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date >= ${date1}
      AND (p.confirmed_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date < ${date2}`, values);

  const loans = await first(pool, `SELECT
      count(DISTINCT l.id) FILTER (WHERE l.status='ACTIVE')::int AS active,
      count(DISTINCT l.id) FILTER (WHERE l.status='SETTLED')::int AS settled,
      count(i.id) FILTER (WHERE i.status='OVERDUE')::int AS overdue_installments,
      count(i.id) FILTER (WHERE i.overdue_days>0)::int AS late_installments
    FROM fintrust.lending_loans l LEFT JOIN fintrust.lending_installments i ON i.loan_id=l.id
    WHERE ${org('l')} AND (l.disbursed_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date >= ${date1}
      AND (l.disbursed_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date < ${date2}`, values);

  const ledger = await first(pool, `SELECT
      coalesce(sum(c.amount_vnd) FILTER (WHERE c.status='ACCRUED'),0)::bigint AS accrued,
      coalesce(sum(c.amount_vnd) FILTER (WHERE c.status='RECEIVED'),0)::bigint AS received,
      coalesce(sum(c.amount_vnd) FILTER (WHERE c.status='ACCRUED'),0)::bigint AS outstanding,
      coalesce(sum(c.amount_vnd) FILTER (WHERE c.status='REVERSED'),0)::bigint AS reversed
    FROM fintrust.lending_commissions c JOIN fintrust.applications a ON a.id=c.application_id
    WHERE ${org('a')} AND (c.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date >= ${date1}
      AND (c.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date < ${date2}`, values);

  const n = value => Number(value ?? 0);
  return {
    from, to,
    applications: { total, byStatus },
    payouts: { confirmedCount: n(payouts?.count), confirmedVnd: n(payouts?.amount) },
    loans: {
      activeCount: n(loans?.active), settledCount: n(loans?.settled),
      overdueInstallments: n(loans?.overdue_installments), lateInstallments: n(loans?.late_installments)
    },
    ledger: {
      accruedVnd: n(ledger?.accrued), receivedVnd: n(ledger?.received),
      outstandingVnd: n(ledger?.outstanding), reversedVnd: n(ledger?.reversed)
    },
    commissionBps: 50,
    autopayFeeVnd: 19000
  };
}

function xmlEscape(value) {
  return text(value).replace(/[<>&"']/g, char => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;'
  })[char]);
}

function columnName(index) {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + (n - 1) % 26) + name;
  }
  return name;
}

function sheetXml(rows) {
  const body = rows.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      const ref = `${columnName(columnIndex)}${rowIndex + 1}`;
      if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}"><v>${value}</v></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(value)}</t></is></c>`;
    }).join('');
    return `<row r="${rowIndex + 1}">${cells}</row>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

function zip(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const compressed = deflateRawSync(data);
    const checksum = crc32(data);
    const nameBytes = Buffer.from(name, 'utf8');
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x0800, 6);
    header.writeUInt16LE(8, 8);
    header.writeUInt16LE(0, 10);
    header.writeUInt16LE(0, 12);
    header.writeUInt32LE(checksum, 14);
    header.writeUInt32LE(compressed.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(nameBytes.length, 26);
    header.writeUInt16LE(0, 28);
    chunks.push(header, nameBytes, compressed);
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBytes.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    central.push(centralHeader, nameBytes);
    offset += header.length + nameBytes.length + compressed.length;
  }
  const centralBuffer = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuffer.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...chunks, centralBuffer, end]);
}

export function dashboardWorkbook(metrics) {
  const rows = [
    ['FinTrust lending dashboard'], [],
    ['From', metrics.from], ['To (exclusive)', metrics.to], [],
    ['Applications'], ['Status', 'Count'],
    ...Object.entries(metrics.applications.byStatus).sort(([a], [b]) => a.localeCompare(b)),
      ['Total', metrics.applications.total], [],
    ['Payouts'], ['Confirmed count', metrics.payouts.confirmedCount],
    ['Confirmed VND', metrics.payouts.confirmedVnd], [],
    ['Loans'], ['Active', metrics.loans.activeCount], ['Settled', metrics.loans.settledCount],
    ['Overdue installments', metrics.loans.overdueInstallments],
    ['Late installments', metrics.loans.lateInstallments], [],
    ['Commission ledger'], ['Accrued VND', metrics.ledger.accruedVnd],
    ['Received VND', metrics.ledger.receivedVnd], ['Outstanding VND', metrics.ledger.outstandingVnd],
    ['Reversed VND', metrics.ledger.reversedVnd], [],
    ['Commission bps', metrics.commissionBps], ['AutoPay fee VND', metrics.autopayFeeVnd]
  ];
  return zip([
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Dashboard" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`],
    ['xl/worksheets/sheet1.xml', sheetXml(rows)]
  ]);
}

export function createLendingDashboard(pool) {
  return {
    async report(session, url, excel = false) {
      if (url.get('organizationId') && session.role !== 'PLATFORM_ADMIN') {
        fail(403, 'FORBIDDEN', 'Tài khoản không có quyền thực hiện thao tác này.');
      }
      const { from, to } = parseRange(url);
      const { organizationId } = await scopeFor(pool, session, url);
      const data = await metrics(pool, organizationId, from, to);
      if (!excel) return { organizationId, ...data };
      return {
        filename: `fintrust-${session.role === 'PLATFORM_ADMIN' ? 'admin' : 'lender'}-dashboard-${from}-${to}.xlsx`,
        bytes: dashboardWorkbook(data)
      };
    }
  };
}
