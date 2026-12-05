import { Link } from 'react-router-dom';
import { ArrowRight, Building2, Check, Scale } from 'lucide-react';
import { useCompare } from '../context/CompareContext';
import type { V2PublicPackage, V2RepaymentMethod } from '../types/v2Phase04';
import { formatCompactVnd } from '../utils/format';
import { Badge } from './StatusBadge';

const REPAYMENT_SHORT: Record<V2RepaymentMethod, string> = {
  AMORTIZED_FIXED: 'Trả góp đều',
  EQUAL_PRINCIPAL: 'Trả gốc đều',
};

export function V2PackageCard({ pkg }: { pkg: V2PublicPackage }) {
  const { isSelected, togglePackage } = useCompare();
  const selected = isSelected(pkg.id);

  return (
    <article
      className="ft-card ft-card-pad ft-stack-md"
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        height: '100%',
      }}
    >
      <div className="ft-stack-sm">
        <div className="ft-row-between" style={{ gap: 8 }}>
          <span
            className="ft-row"
            style={{
              fontSize: '0.8125rem',
              color: 'var(--ft-text-secondary)',
              fontWeight: 600,
            }}
          >
            <Building2 size={15} aria-hidden="true" />
            {pkg.organizationName ?? pkg.organizationId}
          </span>
          <Badge tone="neutral">{REPAYMENT_SHORT[pkg.repaymentMethod]}</Badge>
        </div>

        <h3 style={{ margin: 0, fontSize: '1.125rem', lineHeight: 1.35 }}>
          <Link
            to={`/loans/${encodeURIComponent(pkg.id)}`}
            style={{ color: 'var(--ft-navy)' }}
          >
            {pkg.name}
          </Link>
        </h3>

        <div
          style={{
            fontSize: '0.75rem',
            color: 'var(--ft-text-muted)',
            overflowWrap: 'anywhere',
          }}
        >
          Mã gói: <code>{pkg.id}</code> · Phiên bản:{' '}
          <code>{pkg.packageVersionId}</code>
        </div>
      </div>

      <div className="ft-stack-md">
        <dl
          style={{
            margin: 0,
            padding: '12px',
            borderRadius: 'var(--ft-radius-sm)',
            backgroundColor: 'var(--ft-bg)',
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: '10px 12px',
          }}
        >
          <div>
            <dt style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
              Lãi suất năm
            </dt>
            <dd
              className="tabular-nums"
              style={{
                margin: 0,
                fontWeight: 700,
                fontSize: '1.0625rem',
                color: 'var(--ft-primary)',
              }}
            >
              {pkg.annualInterestPct}%/năm
            </dd>
          </div>

          <div>
            <dt style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
              Kỳ hạn
            </dt>
            <dd
              className="tabular-nums"
              style={{ margin: 0, fontWeight: 600 }}
            >
              {pkg.minTermMonths}–{pkg.maxTermMonths} tháng
            </dd>
          </div>

          <div style={{ gridColumn: '1 / -1' }}>
            <dt style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
              Hạn mức hỗ trợ
            </dt>
            <dd
              className="tabular-nums"
              style={{ margin: 0, fontWeight: 600 }}
            >
              {formatCompactVnd(pkg.minAmountVnd)} –{' '}
              {formatCompactVnd(pkg.maxAmountVnd)}
            </dd>
          </div>
        </dl>

        <div className="ft-row-between">
          <button
            type="button"
            onClick={() => togglePackage(pkg.id)}
            aria-pressed={selected}
            className={`ft-btn ft-btn-sm ${
              selected ? 'ft-btn-secondary' : 'ft-btn-outline'
            }`}
          >
            {selected ? (
              <Check size={15} aria-hidden="true" />
            ) : (
              <Scale size={15} aria-hidden="true" />
            )}
            {selected ? 'Đã chọn so sánh' : 'So sánh'}
          </button>

          <Link
            to={`/loans/${encodeURIComponent(pkg.id)}`}
            className="ft-btn ft-btn-primary ft-btn-sm"
          >
            Chi tiết
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}
