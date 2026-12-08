import { Link } from 'react-router-dom';
import { ArrowUpRight, Check, Scale } from 'lucide-react';
import { useCompare } from '../context/CompareContext';
import type { V2PublicPackage } from '../types/v2Phase04';
import { formatCompactVnd } from '../utils/format';
import {
  REPAYMENT_SHORT_LABEL,
  formatCleanOrgName,
  formatCleanPackageName,
  formatRateValue,
} from '../utils/displayText';

export function V2PackageCard({ pkg }: { pkg: V2PublicPackage }) {
  const { isSelected, togglePackage } = useCompare();
  const selected = isSelected(pkg.id);
  const organization = formatCleanOrgName(pkg.organizationName);
  const title = formatCleanPackageName(pkg.name, organization);

  return (
    <article
      className={`ft-ed-pkg-card ft-ed-scroll-item ${
        selected ? 'ft-ed-pkg-card--selected' : ''
      }`}
    >
      <header>
        <div className="ft-ed-pkg-head">
          {organization ? (
            <p className="ft-ed-pkg-org">{organization}</p>
          ) : (
            <span />
          )}
          <span className="ft-ed-method-pill">
            {REPAYMENT_SHORT_LABEL[pkg.repaymentMethod]}
          </span>
        </div>
        <h3 className="ft-ed-pkg-title">{title}</h3>
      </header>

      <dl className="ft-ed-pkg-metrics">
        <div className="ft-ed-pkg-rate">
          <dt>Lãi suất năm</dt>
          <dd>
            {formatRateValue(pkg.annualInterestPct)}
            <small>%/năm</small>
          </dd>
        </div>

        <div>
          <dt>Hạn mức vay</dt>
          <dd>
            {formatCompactVnd(pkg.minAmountVnd)} –{' '}
            {formatCompactVnd(pkg.maxAmountVnd)}
          </dd>
        </div>

        <div>
          <dt>Kỳ hạn</dt>
          <dd>
            {pkg.minTermMonths}–{pkg.maxTermMonths} tháng
          </dd>
        </div>
      </dl>

      <div className="ft-ed-pkg-actions">
        <Link
          to={`/loans/${encodeURIComponent(pkg.id)}`}
          className="ft-ed-pkg-open-link"
          aria-label={`Xem điều kiện vay: ${title}`}
        >
          Xem điều kiện vay
          <ArrowUpRight size={18} aria-hidden="true" />
        </Link>

        <button
          type="button"
          className="ft-ed-compare-btn"
          aria-pressed={selected}
          aria-label={
            selected
              ? `Bỏ ${title} khỏi danh sách so sánh`
              : `Chọn ${title} để so sánh`
          }
          onClick={(event) => {
            event.stopPropagation();
            togglePackage(pkg.id);
          }}
        >
          {selected ? (
            <Check size={15} aria-hidden="true" />
          ) : (
            <Scale size={15} aria-hidden="true" />
          )}
          {selected ? 'Đã chọn' : 'So sánh'}
        </button>
      </div>
    </article>
  );
}
