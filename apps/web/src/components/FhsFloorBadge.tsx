import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Badge } from './StatusBadge';
import type { V2FhsFloorAssessment } from '../types/v2Phase06';

/**
 * Canonical FinTrust FHS tier label on 0–100 scale.
 * Low band (0–49) is consistently labeled "Yếu" (never "Xấu").
 */
export function formatFhsTierLabel(score: number): string {
  if (score >= 85) return 'Tốt';
  if (score >= 70) return 'Khá';
  if (score >= 50) return 'Trung bình';
  return 'Yếu';
}

export function formatFloorComparison(
  assessment: V2FhsFloorAssessment,
): string | null {
  if (assessment.minFhs === null || assessment.minFhs === undefined) {
    return null;
  }
  return `${assessment.score}/100 so với ${assessment.minFhs}/100`;
}

/**
 * Compact badge for application list rows & dashboard tables.
 * Returns null when `assessment` is hidden by API role permissions or has no floor.
 */
export function FhsFloorBadge({
  assessment,
  showNumbers = true,
}: {
  assessment?: V2FhsFloorAssessment | null;
  showNumbers?: boolean;
}) {
  if (!assessment || assessment.outcome === 'NO_FLOOR') {
    return null;
  }

  const comparison = formatFloorComparison(assessment);

  if (assessment.outcome === 'BELOW_FLOOR') {
    return (
      <span
        className="ft-row"
        style={{ gap: 6, flexWrap: 'wrap' }}
        data-testid="fhs-below-floor-badge"
      >
        <Badge tone="warning">Dưới điểm sàn · Cần xét thủ công</Badge>
        {showNumbers && comparison && (
          <span
            className="tabular-nums"
            style={{
              fontSize: '0.78125rem',
              fontWeight: 600,
              color: 'var(--ft-warning-text)',
            }}
          >
            {comparison} ({formatFhsTierLabel(assessment.score)})
          </span>
        )}
      </span>
    );
  }

  return (
    <span
      className="ft-row"
      style={{ gap: 6, flexWrap: 'wrap' }}
      data-testid="fhs-meets-floor-badge"
    >
      <Badge tone="success">Đạt điểm sàn</Badge>
      {showNumbers && comparison && (
        <span
          className="tabular-nums"
          style={{
            fontSize: '0.78125rem',
            color: 'var(--ft-text-secondary)',
          }}
        >
          {comparison}
        </span>
      )}
    </span>
  );
}

/**
 * Detailed floor comparison callout for application detail screens.
 * Strictly respects API visibility (renders null if API returns fhsFloorAssessment: null).
 */
export function FhsFloorAssessmentBanner({
  assessment,
}: {
  assessment?: V2FhsFloorAssessment | null;
}) {
  if (!assessment || assessment.outcome === 'NO_FLOOR') {
    return null;
  }

  const tier = formatFhsTierLabel(assessment.score);
  const comparison = formatFloorComparison(assessment);

  if (assessment.outcome === 'BELOW_FLOOR') {
    return (
      <div
        className="ft-alert ft-alert-warning"
        role="status"
        data-testid="fhs-floor-detail-banner"
      >
        <div className="ft-stack-sm" style={{ gap: 4 }}>
          <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <AlertTriangle size={16} aria-hidden="true" />
            <strong>Dưới điểm sàn · Cần xét thủ công</strong>
            {comparison && (
              <span className="tabular-nums" style={{ fontWeight: 700 }}>
                ({comparison} · Mức {tier})
              </span>
            )}
          </div>
          <span style={{ fontSize: '0.84375rem', lineHeight: 1.5 }}>
            Điểm FHS lúc nộp hồ sơ là{' '}
            <strong className="tabular-nums">{assessment.score}/100</strong> (
            {tier}), thấp hơn điểm sàn{' '}
            <strong className="tabular-nums">{assessment.minFhs}/100</strong>{' '}
            của phiên bản gói. Hồ sơ dưới ngưỡng vẫn được nộp và chuyển sang xét
            duyệt thủ công theo đúng quy trình.
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="ft-alert ft-alert-success"
      role="status"
      data-testid="fhs-floor-detail-banner"
    >
      <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <CheckCircle2 size={16} aria-hidden="true" />
        <strong>Đạt điểm sàn phiên bản gói</strong>
        {comparison && (
          <span className="tabular-nums">
            ({comparison} · Mức {tier})
          </span>
        )}
      </div>
    </div>
  );
}
