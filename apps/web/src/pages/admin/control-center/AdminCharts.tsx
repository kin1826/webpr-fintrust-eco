import { useState } from 'react';
import {
  Activity,
  BarChart3,
  Clock,
  Landmark,
  PieChart,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type {
  AdminDateRangeKey,
  ApplicationStatusSlice,
  CapitalOverviewData,
  FhsAnalyticsSummary,
  LoanActivityPoint,
} from '../../../services/adminDashboardAdapter';
import { formatVnd } from '../../../utils/format';

function buildSmoothPath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return '';
  if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;
  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i += 1) {
    const curr = coords[i];
    const next = coords[i + 1];
    const midX = (curr.x + next.x) / 2;
    d += ` C ${midX.toFixed(1)} ${curr.y.toFixed(1)}, ${midX.toFixed(1)} ${next.y.toFixed(1)}, ${next.x.toFixed(1)} ${next.y.toFixed(1)}`;
  }
  return d;
}

export function LoanActivityChart({
  points,
  range,
}: {
  points: LoanActivityPoint[];
  range: AdminDateRangeKey;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = 560;
  const height = 220;
  const pad = { top: 18, right: 20, bottom: 32, left: 36 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(
    4,
    ...points.map((p) => Math.max(p.submitted, p.approved, p.declined)),
  );
  const yMax = Math.ceil(maxVal / 2) * 2;
  const yTicks = [0, Math.round(yMax * 0.5), yMax];

  const getX = (idx: number) =>
    points.length <= 1
      ? pad.left + plotW / 2
      : pad.left + (idx / (points.length - 1)) * plotW;
  const getY = (val: number) => pad.top + plotH - (val / yMax) * plotH;

  const submittedCoords = points.map((p, i) => ({
    x: getX(i),
    y: getY(p.submitted),
  }));
  const approvedCoords = points.map((p, i) => ({
    x: getX(i),
    y: getY(p.approved),
  }));

  const submittedLine = buildSmoothPath(submittedCoords);
  const approvedLine = buildSmoothPath(approvedCoords);
  const submittedArea =
    submittedCoords.length > 0
      ? `${submittedLine} L ${submittedCoords[submittedCoords.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${submittedCoords[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`
      : '';

  const totalInRange = points.reduce((s, p) => s + p.submitted, 0);
  const hoveredPoint = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <section
      className="ft-acc-card ft-acc-enter ft-acc-enter-d1"
      aria-labelledby="acc-loan-activity-title"
    >
      <div className="ft-acc-card-header">
        <div>
          <div className="ft-acc-card-title-row">
            <Activity size={17} color="#047857" aria-hidden="true" />
            <h2 id="acc-loan-activity-title" className="ft-acc-card-title">
              Hoạt động hồ sơ vay
            </h2>
          </div>
          <p className="ft-acc-card-sub">
            Biến động số lượng hồ sơ tiếp nhận và đã thẩm định ({range === '7d' ? '7 ngày qua' : range === '30d' ? '30 ngày qua' : '90 ngày qua'}).
          </p>
        </div>

        <div className="ft-acc-chart-legend" aria-label="Chú giải biểu đồ">
          <span className="ft-acc-legend-item">
            <span
              className="ft-acc-legend-dot"
              style={{ background: '#047857' }}
            />
            Tiếp nhận
          </span>
          <span className="ft-acc-legend-item">
            <span
              className="ft-acc-legend-dot"
              style={{ background: '#34D399' }}
            />
            Đã thẩm định
          </span>
        </div>
      </div>

      <div className="ft-acc-chart-wrap" onMouseLeave={() => setHoveredIdx(null)}>
        <svg
          key={range}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Biểu đồ hoạt động hồ sơ vay theo thời gian"
          style={{ width: '100%', height: 'auto', display: 'block' }}
        >
          <defs>
            <linearGradient id="ftAccAreaEmerald" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10B981" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {yTicks.map((tick) => {
            const y = getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeDasharray={tick === 0 ? undefined : '3 3'}
                />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#64748B"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {submittedArea && (
            <path
              d={submittedArea}
              fill="url(#ftAccAreaEmerald)"
              className="ft-acc-svg-area"
            />
          )}

          {submittedLine && (
            <path
              d={submittedLine}
              fill="none"
              stroke="#047857"
              strokeWidth="2.4"
              strokeLinecap="round"
              className="ft-acc-svg-line"
            />
          )}

          {approvedLine && (
            <path
              d={approvedLine}
              fill="none"
              stroke="#34D399"
              strokeWidth="2.2"
              strokeLinecap="round"
              className="ft-acc-svg-line"
            />
          )}

          {points.map((pt, idx) => {
            const x = getX(idx);
            const ySub = getY(pt.submitted);
            const yApp = getY(pt.approved);
            const isHovered = hoveredIdx === idx;
            return (
              <g
                key={`${pt.label}-${idx}`}
                onMouseEnter={() => setHoveredIdx(idx)}
                style={{ cursor: 'pointer' }}
              >
                {isHovered && (
                  <line
                    x1={x}
                    y1={pad.top}
                    x2={x}
                    y2={pad.top + plotH}
                    stroke="#CBD5E1"
                    strokeDasharray="3 3"
                  />
                )}
                <circle
                  cx={x}
                  cy={ySub}
                  r={isHovered ? 5 : 3.5}
                  fill="#FFFFFF"
                  stroke="#047857"
                  strokeWidth="2.2"
                />
                <circle
                  cx={x}
                  cy={yApp}
                  r={isHovered ? 4.5 : 3}
                  fill="#FFFFFF"
                  stroke="#34D399"
                  strokeWidth="2"
                />
                <rect
                  x={x - 24}
                  y={pad.top}
                  width={48}
                  height={plotH}
                  fill="transparent"
                />
                <text
                  x={x}
                  y={height - 10}
                  textAnchor="middle"
                  fontSize="11"
                  fill="#64748B"
                >
                  {pt.label}
                </text>
              </g>
            );
          })}
        </svg>

        {hoveredPoint && hoveredIdx !== null && (
          <div
            className="ft-acc-chart-tooltip"
            style={{
              left: `clamp(8px, calc(${(getX(hoveredIdx) / width) * 100}% - 66px), calc(100% - 150px))`,
              top: 8,
            }}
          >
            <div style={{ fontWeight: 700, marginBottom: 4 }}>
              {hoveredPoint.fullDate}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <span style={{ color: '#A7F3D0' }}>Tiếp nhận:</span>
              <strong>{hoveredPoint.submitted}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <span style={{ color: '#6EE7B7' }}>Đã thẩm định:</span>
              <strong>{hoveredPoint.approved}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <span style={{ color: '#FCA5A5' }}>Từ chối:</span>
              <strong>{hoveredPoint.declined}</strong>
            </div>
          </div>
        )}

        {totalInRange === 0 && (
          <div
            style={{
              marginTop: 8,
              fontSize: '0.8125rem',
              color: '#64748B',
            }}
          >
            Chưa có hồ sơ phát sinh trong khoảng thời gian đã chọn.
          </div>
        )}
      </div>
    </section>
  );
}

export function ApplicationStatusChart({
  slices,
  total,
}: {
  slices: ApplicationStatusSlice[];
  total: number;
}) {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const size = 160;
  const radius = 58;
  const strokeWidth = 22;
  const circumference = 2 * Math.PI * radius;

  const nonZero = slices.filter((s) => s.count > 0);
  let cumulative = 0;

  return (
    <section
      className="ft-acc-card ft-acc-enter ft-acc-enter-d2"
      aria-labelledby="acc-app-status-title"
    >
      <div className="ft-acc-card-header">
        <div>
          <div className="ft-acc-card-title-row">
            <PieChart size={17} color="#047857" aria-hidden="true" />
            <h2 id="acc-app-status-title" className="ft-acc-card-title">
              Trạng thái hồ sơ
            </h2>
          </div>
          <p className="ft-acc-card-sub">
            Tách biệt bước thẩm định Admin và quyết định của Tổ chức.
          </p>
        </div>
      </div>

      <div className="ft-acc-donut-layout">
        <div
          style={{
            position: 'relative',
            width: size,
            height: size,
            margin: '0 auto',
          }}
        >
          <svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            role="img"
            aria-label={`Biểu đồ trạng thái ${total} hồ sơ vay`}
          >
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke="#F1F5F9"
              strokeWidth={strokeWidth}
            />
            {total > 0 &&
              nonZero.map((slice) => {
                const fraction = slice.count / total;
                const dashLen = fraction * circumference;
                const offset = -cumulative * circumference;
                cumulative += fraction;
                const isActive = activeKey === slice.key;
                return (
                  <circle
                    key={slice.key}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={slice.color}
                    strokeWidth={isActive ? strokeWidth + 3 : strokeWidth}
                    strokeDasharray={`${dashLen} ${circumference}`}
                    strokeDashoffset={offset}
                    transform={`rotate(-90 ${size / 2} ${size / 2})`}
                    style={{
                      cursor: 'pointer',
                      transition: 'stroke-width 160ms ease',
                    }}
                    onMouseEnter={() => setActiveKey(slice.key)}
                    onMouseLeave={() => setActiveKey(null)}
                  />
                );
              })}
          </svg>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
            }}
          >
            <span
              className="tabular-nums"
              style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0F172A' }}
            >
              {total}
            </span>
            <span style={{ fontSize: '0.72rem', color: '#64748B' }}>
              Tổng hồ sơ
            </span>
          </div>
        </div>

        <div className="ft-acc-status-list">
          {slices.map((slice) => (
            <div
              key={slice.key}
              className="ft-acc-status-row"
              onMouseEnter={() => setActiveKey(slice.key)}
              onMouseLeave={() => setActiveKey(null)}
              style={{
                background:
                  activeKey === slice.key ? '#F8FAFC' : 'transparent',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  className="ft-acc-legend-dot"
                  style={{ background: slice.color }}
                />
                <span style={{ color: '#0F172A', fontWeight: 500 }}>
                  {slice.label}
                </span>
              </div>
              <div
                className="tabular-nums"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontWeight: 700,
                }}
              >
                <span>{slice.percentage}%</span>
                <span style={{ color: '#64748B', fontWeight: 500 }}>
                  ({slice.count})
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FHSDistributionChart({ fhs }: { fhs: FhsAnalyticsSummary }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxCount = Math.max(1, ...fhs.buckets.map((b) => b.count));

  const width = 380;
  const height = 185;
  const pad = { top: 24, right: 12, bottom: 34, left: 26 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const barGap = 14;
  const barW = (plotW - barGap * (fhs.buckets.length - 1)) / fhs.buckets.length;

  return (
    <section
      id="section-fhs"
      className="ft-acc-card ft-acc-enter ft-acc-enter-d2"
      aria-labelledby="acc-fhs-title"
    >
      <div className="ft-acc-card-header">
        <div>
          <div className="ft-acc-card-title-row">
            <BarChart3 size={17} color="#047857" aria-hidden="true" />
            <h2 id="acc-fhs-title" className="ft-acc-card-title">
              Phân bố điểm FHS
            </h2>
          </div>
          <p className="ft-acc-card-sub">
            Sức khỏe tài chính người vay theo thang điểm thực tế 0–100 (mô hình D/A/R/I).
          </p>
        </div>
      </div>

      <div className="ft-acc-fhs-layout">
        <div className="ft-acc-chart-wrap" onMouseLeave={() => setHoveredIdx(null)}>
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label="Biểu đồ phân bố điểm Financial Health Score thang 0 đến 100"
            style={{ width: '100%', height: 'auto', display: 'block' }}
          >
            {[0, 0.5, 1].map((ratio) => {
              const y = pad.top + plotH * (1 - ratio);
              return (
                <line
                  key={ratio}
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeDasharray={ratio === 0 ? undefined : '3 3'}
                />
              );
            })}

            {fhs.buckets.map((bucket, idx) => {
              const x = pad.left + idx * (barW + barGap);
              const barH =
                bucket.count > 0
                  ? Math.max(8, (bucket.count / maxCount) * plotH)
                  : 3;
              const y = pad.top + plotH - barH;
              const isHovered = hoveredIdx === idx;
              return (
                <g
                  key={bucket.rangeLabel}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  style={{ cursor: 'pointer' }}
                >
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={barH}
                    rx={5}
                    fill={bucket.color}
                    opacity={isHovered ? 1 : 0.9}
                    className="ft-acc-bar-rect"
                  />
                  <text
                    x={x + barW / 2}
                    y={y - 6}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="700"
                    fill="#0F172A"
                  >
                    {bucket.count}
                  </text>
                  <text
                    x={x + barW / 2}
                    y={height - 12}
                    textAnchor="middle"
                    fontSize="10.5"
                    fill="#64748B"
                  >
                    {bucket.rangeLabel}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="ft-acc-fhs-summary">
          <div style={{ fontSize: '0.8125rem', color: '#64748B', fontWeight: 600 }}>
            Điểm FHS trung bình
          </div>
          <div className="ft-acc-fhs-avg">
            {fhs.averageScore !== null ? (
              <>
                {fhs.averageScore}
                <span
                  style={{
                    fontSize: '0.9375rem',
                    fontWeight: 600,
                    color: '#64748B',
                  }}
                >
                  {' '}
                  / {fhs.scaleMax}
                </span>
              </>
            ) : (
              <span style={{ fontSize: '1.25rem', color: '#64748B' }}>—</span>
            )}
          </div>
          <div style={{ fontSize: '0.8125rem', color: '#475569' }}>
            Đã đánh giá:{' '}
            <strong className="tabular-nums">{fhs.evaluatedCount}</strong> hồ sơ
          </div>
          <div style={{ fontSize: '0.75rem', color: '#64748B', lineHeight: 1.45 }}>
            {hoveredIdx !== null
              ? `Nhóm ${fhs.buckets[hoveredIdx].rangeLabel} (${fhs.buckets[hoveredIdx].tierLabel}): ${fhs.buckets[hoveredIdx].count} hồ sơ.`
              : 'Điểm tổng hợp từ 4 trụ cột D · A · R · I của báo cáo thẩm định.'}
          </div>
        </div>
      </div>
    </section>
  );
}

export function CapitalOverviewCard({
  capital,
}: {
  capital: CapitalOverviewData;
}) {
  const activeRatio =
    capital.requestedActiveVnd > 0 && capital.disbursedVnd != null
      ? Math.min(
          100,
          Math.round((capital.disbursedVnd / capital.requestedActiveVnd) * 100),
        )
      : 0;

  return (
    <section
      id="section-capital"
      className="ft-acc-card ft-acc-enter ft-acc-enter-d3"
      aria-labelledby="acc-capital-title"
    >
      <div className="ft-acc-card-header">
        <div>
          <div className="ft-acc-card-title-row">
            <Wallet size={17} color="#047857" aria-hidden="true" />
            <h2 id="acc-capital-title" className="ft-acc-card-title">
              Tổng quan hạn mức &amp; giải ngân
            </h2>
          </div>
          <p className="ft-acc-card-sub">
            Theo dõi nhu cầu vốn hiện hành và tiến độ giải ngân (VND).
          </p>
        </div>
      </div>

      <div className="ft-acc-capital-list">
        <div className="ft-acc-capital-row">
          <div className="ft-acc-capital-head">
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontSize: '0.875rem',
                color: '#334155',
                fontWeight: 500,
              }}
            >
              <Landmark size={15} color="#047857" aria-hidden="true" />
              Tổng hạn mức nền tảng
            </span>
            <strong className="tabular-nums" style={{ fontSize: '0.9375rem' }}>
              {capital.totalLimitVnd !== null
                ? formatVnd(capital.totalLimitVnd)
                : 'Chờ API hạn mức'}
            </strong>
          </div>
          <div className="ft-acc-capital-bar-track">
            <div
              className="ft-acc-capital-bar-fill"
              style={{
                width: capital.utilizationPct !== null ? `${capital.utilizationPct}%` : '0%',
                background: '#142638',
              }}
            />
          </div>
        </div>

        <div className="ft-acc-capital-row">
          <div className="ft-acc-capital-head">
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontSize: '0.875rem',
                color: '#334155',
                fontWeight: 500,
              }}
            >
              <Clock size={15} color="#D97706" aria-hidden="true" />
              Giá trị hồ sơ đang xử lý
            </span>
            <strong className="tabular-nums" style={{ fontSize: '0.9375rem' }}>
              {formatVnd(capital.requestedActiveVnd)}
            </strong>
          </div>
          <div className="ft-acc-capital-bar-track">
            <div
              className="ft-acc-capital-bar-fill"
              style={{
                width: capital.requestedActiveVnd > 0 ? '100%' : '0%',
                background: '#F59E0B',
              }}
            />
          </div>
        </div>

        <div className="ft-acc-capital-row">
          <div className="ft-acc-capital-head">
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontSize: '0.875rem',
                color: '#334155',
                fontWeight: 500,
              }}
            >
              <TrendingUp size={15} color="#047857" aria-hidden="true" />
              Vốn đã giải ngân
            </span>
            <strong
              className="tabular-nums"
              style={{ fontSize: '0.9375rem', color: '#047857' }}
            >
              {capital.disbursedVnd == null ? '—' : formatVnd(capital.disbursedVnd)}{' '}
              <span style={{ fontSize: '0.75rem', color: '#64748B', fontWeight: 500 }}>
                {capital.disbursedVnd != null && `(${activeRatio}%)`}
              </span>
            </strong>
          </div>
          <div className="ft-acc-capital-bar-track">
            <div
              className="ft-acc-capital-bar-fill"
              style={{
                width: `${activeRatio}%`,
                background: '#047857',
              }}
            />
          </div>
        </div>

        <div
          style={{
            padding: '9px 11px',
            borderRadius: 8,
            background: '#F8FAFC',
            border: '1px solid #E2E8F0',
            fontSize: '0.75rem',
            color: '#64748B',
            lineHeight: 1.45,
          }}
        >
          {capital.note}
        </div>
      </div>
    </section>
  );
}
