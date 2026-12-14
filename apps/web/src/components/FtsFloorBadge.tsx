import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Badge } from './StatusBadge';
import type { V2FtsFloorAssessment } from '../types/v2Phase06';

/**
 * Canonical FinTrust FTS tier label on 0–100 scale.
 * Low band (0–49) is consistently labeled "Yếu" (never "Xấu").
 */
export function formatFtsTierLabel(score: number): string {
  if (score >= 85) return 'Tốt';
  if (score >= 70) return 'Khá';
  if (score >= 50) return 'Trung bình';
  return 'Yếu';
}

export function formatFloorComparison(
  assessment: V2FtsFloorAssessment,
): string | null {
  if (assessment.minFts === null || assessment.minFts === undefined) {
    return null;
  }
  return `${assessment.score}/100 so với ${assessment.minFts}/100`;
}

/**
 * Compact badge for application list rows & dashboard tables.
 * Returns null when `assessment` is hidden by API role permissions or has no floor.
 */
export function FtsFloorBadge({
  assessment,
  showNumbers = true,
}: {
  assessment?: V2FtsFloorAssessment | null;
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
        data-testid="fts-below-floor-badge"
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
            {comparison} ({formatFtsTierLabel(assessment.score)})
          </span>
        )}
      </span>
    );
  }

  return (
    <span
      className="ft-row"
      style={{ gap: 6, flexWrap: 'wrap' }}
      data-testid="fts-meets-floor-badge"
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
 * Strictly respects API visibility (renders null if API returns ftsFloorAssessment: null).
 */
export function FtsFloorAssessmentBanner({
  assessment,
}: {
  assessment?: V2FtsFloorAssessment | null;
}) {
  if (!assessment || assessment.outcome === 'NO_FLOOR') {
    return null;
  }

  const tier = formatFtsTierLabel(assessment.score);
  const comparison = formatFloorComparison(assessment);

  if (assessment.outcome === 'BELOW_FLOOR') {
    return (
      <div
        className="ft-alert ft-alert-warning"
        role="status"
        data-testid="fts-floor-detail-banner"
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
            Điểm FTS lúc nộp hồ sơ là{' '}
            <strong className="tabular-nums">{assessment.score}/100</strong> (
            {tier}), thấp hơn điểm sàn{' '}
            <strong className="tabular-nums">{assessment.minFts}/100</strong>{' '}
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
      data-testid="fts-floor-detail-banner"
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
