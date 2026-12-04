import { Activity, Info } from 'lucide-react';
import { DemoDataBadge } from '../../components/StatusBadge';
import type { AssessmentReport } from '../../types/contracts';
import { formatDateTime } from '../../utils/format';
import { ReadinessBadge } from '../labels';

export function AiReportCard({
  report,
  viewerLabel,
}: {
  report: AssessmentReport | null;
  viewerLabel: string;
}) {
  return (
    <section
      className="ft-card ft-card-pad ft-stack-md"
      aria-label="Báo cáo đánh giá AI mô phỏng"
    >
      <div className="ft-row-between">
        <div className="ft-row">
          <Activity size={20} color="var(--ft-primary)" aria-hidden="true" />
          <h2 style={{ margin: 0, fontSize: '1.1875rem' }}>
            Báo cáo AI FinTrust {report ? `(${report.version})` : ''}
          </h2>
        </div>
        <DemoDataBadge label={viewerLabel} />
      </div>

      {report === null ? (
        <div className="ft-alert ft-alert-warning" role="status">
          <Info size={18} aria-hidden="true" />
          <div className="ft-stack-sm" style={{ gap: 4 }}>
            <strong>Chưa có báo cáo phân tích mô phỏng</strong>
            <span style={{ fontSize: '0.875rem' }}>
              Hồ sơ này chưa có bản ghi AssessmentReport từ API (ví dụ hồ sơ
              hạt nhân P0 cũ hoặc đang chờ tạo báo cáo).
            </span>
          </div>
        </div>
      ) : (
        <div className="ft-stack-md">
          <div
            style={{
              padding: 16,
              borderRadius: 'var(--ft-radius-md)',
              backgroundColor:
                report.fhs === null
                  ? 'var(--ft-warning-bg)'
                  : 'var(--ft-mint-soft)',
              border: `1px solid ${
                report.fhs === null
                  ? 'var(--ft-warning-border)'
                  : 'var(--ft-success-border)'
              }`,
            }}
            className="ft-row-between"
          >
            <div className="ft-stack-sm" style={{ gap: 4 }}>
              <div
                style={{
                  fontSize: '0.8125rem',
                  color: 'var(--ft-text-secondary)',
                }}
              >
                Điểm tổng FHS (thang 0–1.000) • <code>{report.id}</code> •{' '}
                {report.generatedBy}
              </div>
              <strong
                className="tabular-nums"
                style={{
                  fontSize: '1.75rem',
                  color:
                    report.fhs === null
                      ? 'var(--ft-warning-text)'
                      : 'var(--ft-primary)',
                }}
              >
                {report.fhs !== null
                  ? `${report.fhs} / 1.000`
                  : 'Chưa đủ dữ liệu tính FHS'}
              </strong>
            </div>

            <div className="ft-stack-sm" style={{ alignItems: 'flex-end' }}>
              <ReadinessBadge status={report.readinessStatus} />
              <span
                style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}
              >
                Fixture: <code>{report.scoreFixtureVersion}</code> •{' '}
                {formatDateTime(report.generatedAt)}
              </span>
            </div>
          </div>

          <div className="ft-stack-sm">
            <strong style={{ fontSize: '0.875rem' }}>
              Điểm thành phần (chỉ hiển thị cho Admin &amp; Ngân hàng được cấp
              quyền — <code>{report.components.version}</code>)
            </strong>
            <div className="ft-grid ft-grid-2">
              {[
                { label: 'Dòng tiền (Cashflow)', val: report.components.cashflow },
                {
                  label: 'Nghĩa vụ nợ (Debt)',
                  val: report.components.debtObligations,
                },
                {
                  label: 'Lịch sử trả nợ',
                  val: report.components.repaymentHistory,
                },
                {
                  label: 'Độ đầy đủ dữ liệu',
                  val: report.components.dataCompleteness,
                },
              ].map((item) => (
                <div
                  key={item.label}
                  style={{
                    padding: 12,
                    borderRadius: 'var(--ft-radius-sm)',
                    border: '1px solid var(--ft-border)',
                    backgroundColor: 'var(--ft-bg)',
                  }}
                  className="ft-row-between"
                >
                  <span
                    style={{
                      fontSize: '0.875rem',
                      color: 'var(--ft-text-secondary)',
                    }}
                  >
                    {item.label}
                  </span>
                  <strong className="tabular-nums">
                    {item.val !== null ? item.val : 'Thiếu dữ liệu'}
                  </strong>
                </div>
              ))}
            </div>
          </div>

          <div className="ft-stack-sm" style={{ gap: 4 }}>
            <strong style={{ fontSize: '0.875rem' }}>Tóm tắt phân tích</strong>
            <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
              {report.summary}
            </p>
            {report.components.notes.length > 0 && (
              <ul
                style={{
                  margin: '4px 0 0',
                  paddingLeft: 18,
                  fontSize: '0.875rem',
                  color: 'var(--ft-text-secondary)',
                }}
              >
                {report.components.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="ft-alert ft-alert-info">
            <span style={{ fontSize: '0.875rem' }}>
              <strong>Giới hạn mô phỏng:</strong> {report.limitation}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
