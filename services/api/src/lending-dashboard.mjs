import { deflateRawSync, crc32 } from 'node:zlib';
import { fail, first, operatorRoles, tenant, transaction, uuid } from './phase04-db.mjs';
import { applicationQuery } from './application-access-v02.mjs';

const businessDay = /^\d{4}-\d{2}-\d{2}$/;
const text = value => String(value ?? '');

function parseRange(url) {
  const from = url.get('from') ?? '0001-01-01';
  const to = url.get('to') ?? '9999-12-31';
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

async function metrics(pool, organizationId, from, to, audience) {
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
      count(DISTINCT l.id) FILTER (WHERE i.status='OVERDUE')::int AS overdue_loans,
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

  const received = audience === 'admin' ? await first(pool, `SELECT
      coalesce(sum(r.amount_vnd) FILTER (WHERE r.source='COMMISSION'),0) AS commission,
      coalesce(sum(r.amount_vnd) FILTER (WHERE r.source='AUTOPAY_FEE'),0) AS autopay
    FROM fintrust.lending_revenue r
    WHERE ${org('r')}
      AND r.received_at >= (${date1}::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
      AND r.received_at < (${date2}::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`, values) : null;

  const {rows} = await pool.query(`SELECT g.id,g.organization_id,o.name AS organization_name,v.name AS package_name,
      g.amount_vnd,coalesce(lp.amount_vnd,p.amount_vnd) AS confirmed_amount,
      CASE WHEN l.status='SETTLED' THEN 'SETTLED' ELSE g.status END AS status,
      coalesce(g.disbursement_mode,'MANUAL') AS mode,
      CASE WHEN g.admin_actor_id IS NOT NULL THEN 'FINTRUST_ADMIN'
        WHEN g.lending_outcome='CONTRACT_PASS' AND g.handed_off_at IS NOT NULL THEN 'CONTRACT_AUTOMATION' END AS fintrust_source,
      coalesce(b.source,CASE WHEN g.lender_decision IS NOT NULL THEN 'BANK_MEMBER' END) AS bank_source,
      greatest(g.submitted_at,g.lending_updated_at,g.admin_decided_at,g.lender_decided_at,l.settled_at) AS updated_at
    FROM (${applicationQuery}) g JOIN fintrust.organizations o ON o.id=g.organization_id
    JOIN fintrust.package_versions v ON v.id=g.package_version_id
    LEFT JOIN fintrust.lending_payouts lp ON lp.application_id=g.id AND lp.status='SUCCESS'
    LEFT JOIN fintrust.payouts p ON p.application_id=g.id AND p.status='SUCCESS'
    LEFT JOIN fintrust.lending_loans l ON l.application_id=g.id
    LEFT JOIN fintrust.lending_bank_authorizations b ON b.application_id=g.id
    WHERE ${org('g')} AND (g.submitted_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date >= ${date1}
      AND (g.submitted_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date < ${date2}
    ORDER BY g.submitted_at DESC,g.id`, values);
  const items = rows.map(row => ({
    applicationId:row.id, organizationId:row.organization_id, organizationName:row.organization_name,
    packageName:row.package_name, borrowerName:'Người vay mô phỏng', requestedAmountVnd:Number(row.amount_vnd),
    disbursedAmountVnd:row.confirmed_amount == null ? null : Number(row.confirmed_amount),
    status:row.status, disbursementMode:row.mode, fintrustDecisionSource:row.fintrust_source,
    bankDecisionSource:row.bank_source, updatedAt:row.updated_at.toISOString()
  }));
  const countStatus = status => items.filter(row=>row.status===status).length;
  const autoCount = items.filter(row=>row.disbursementMode==='AUTO').length;
  const totals = {
    applications:items.length, awaitingTerms:countStatus('AWAITING_TERMS_ACCEPTANCE'),
    payoutPending:countStatus('PAYOUT_PENDING'), payoutUnknown:countStatus('PAYOUT_UNKNOWN'),
    payoutFailed:countStatus('PAYOUT_FAILED'), disbursed:countStatus('DISBURSED'), settled:countStatus('SETTLED'),
    totalDisbursedVnd:items.reduce((sum,row)=>sum+(row.disbursedAmountVnd ?? 0),0),
    autoCount, manualCount:items.length-autoCount
  };

  const n = value => Number(value ?? 0);
  return {
    from, to, range:{from,to}, totals, items,
    applicationsByStatus:byStatus, disbursedVnd:n(payouts?.amount),
    activeLoans:n(loans?.active), overdueLoans:n(loans?.overdue_loans),
    commission:{rateBps:50,accruedVnd:n(ledger?.accrued),receivedVnd:n(ledger?.received),
      outstandingVnd:n(ledger?.outstanding),reversedVnd:n(ledger?.reversed)},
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
    ...(received ? {revenue:{
      totalReceivedVnd:n(received.commission)+n(received.autopay),
      commissionReceivedVnd:n(received.commission),
      autopayReceivedVnd:n(received.autopay),
      commissionOutstandingVnd:n(ledger.outstanding)
    }} : {}),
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
    ['Commission bps', metrics.commissionBps], ['AutoPay fee VND', metrics.autopayFeeVnd], [],
    ...(metrics.totals ? [['Application cohort totals'], ...Object.entries(metrics.totals), [],
      ['Application ID','Organization ID','Organization','Package','Borrower','Requested VND','Disbursed VND',
        'Status','Mode','FinTrust source','Bank source','Updated at'],
      ...metrics.items.map(row=>[row.applicationId,row.organizationId,row.organizationName,row.packageName,row.borrowerName,
        row.requestedAmountVnd,row.disbursedAmountVnd,row.status,row.disbursementMode,row.fintrustDecisionSource,
        row.bankDecisionSource,row.updatedAt])] : [])
  ];
  return lendingWorkbook(rows,'Dashboard');
}

export function lendingWorkbook(rows,sheetName) {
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
<sheets><sheet name="${xmlEscape(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`],
    ['xl/worksheets/sheet1.xml', sheetXml(rows)]
  ]);
}

export function createLendingDashboard(pool) {
  return {
    async report(session, url, excel = false, audience = null) {
      if (audience && (session.role === 'PLATFORM_ADMIN') !== (audience === 'admin')) {
        fail(403, 'FORBIDDEN', 'Tài khoản không có quyền xem dashboard này.');
      }
      if (url.get('organizationId') && session.role !== 'PLATFORM_ADMIN') {
        fail(403, 'FORBIDDEN', 'Tài khoản không có quyền thực hiện thao tác này.');
      }
      const { from, to } = parseRange(url);
      const data = await transaction(pool,async db=>{
        await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
        const {organizationId,audience:scope} = await scopeFor(db,session,url);
        const result = await metrics(db,organizationId,from,to,scope);
        const organizations = session.role === 'PLATFORM_ADMIN'
          ? (await db.query('SELECT id,name FROM fintrust.organizations ORDER BY name,id')).rows : undefined;
        const organizationName = organizationId
          ? (await first(db,'SELECT name FROM fintrust.organizations WHERE id=$1',[organizationId]))?.name : undefined;
        return {organizationId,organizationName,organizations,...result};
      });
      if (!excel) return data;
      return {
        filename: `fintrust-${session.role === 'PLATFORM_ADMIN' ? 'admin' : 'lender'}-dashboard-${from}-${to}.xlsx`,
        bytes: dashboardWorkbook(data)
      };
    }
  };
}
