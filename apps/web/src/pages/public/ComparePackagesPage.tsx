import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Plus,
  Scale,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { PublicLayout } from '../../layouts/PublicLayout';
import { useCompare } from '../../context/CompareContext';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import type { V2PublicPackage, V2RepaymentMethod } from '../../types/v2Phase04';
import { formatVnd } from '../../utils/format';
import { filterComparePackages } from '../../utils/compare';
import { Button } from '../../components/Button';
import { Badge } from '../../components/StatusBadge';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/StateBlocks';

const REPAYMENT_LABEL: Record<V2RepaymentMethod, string> = {
  AMORTIZED_FIXED: 'Trả góp đều (AMORTIZED_FIXED)',
  EQUAL_PRINCIPAL: 'Trả gốc đều (EQUAL_PRINCIPAL)',
};

export function ComparePackagesPage() {
  const { selectedIds, removePackage, pruneToValidIds, clearCompare } =
    useCompare();
  const [publicPackages, setPublicPackages] = useState<V2PublicPackage[]>([]);
  const [removedHiddenIds, setRemovedHiddenIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadComparison = useCallback(async () => {
    setLoading(true);
    setError(null);

    const res = await v2Phase04Client.public.listPackages({ sort: 'RATE_ASC' });
    if (!res.ok) {
      setError(res.error.message);
      setLoading(false);
      return;
    }

    setPublicPackages(res.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadComparison();
  }, [loadComparison]);

  useEffect(() => {
    if (loading || error) return;
    const validSet = new Set(publicPackages.map((p) => p.id));
    const removed = pruneToValidIds(validSet);
    if (removed.length > 0) {
      setRemovedHiddenIds((prev) =>
        Array.from(new Set([...prev, ...removed])),
      );
    }
  }, [loading, error, publicPackages, pruneToValidIds]);

  const packages = useMemo(
    () => filterComparePackages(selectedIds, publicPackages).valid,
    [publicPackages, selectedIds],
  );

  return (
    <PublicLayout>
      <div className="ft-container" style={{ paddingTop: 32 }}>
        <div className="ft-stack-lg">
          <div className="ft-row-between">
            <div className="ft-stack-sm" style={{ gap: 4 }}>
              <Link
                to="/loans"
                className="ft-btn ft-btn-ghost ft-btn-sm"
                style={{ alignSelf: 'flex-start', paddingLeft: 0 }}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                Quay lại Marketplace
              </Link>
              <div className="ft-row">
                <Scale
                  size={22}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <h1
                  style={{ margin: 0, fontSize: 'clamp(1.5rem, 3vw, 2rem)' }}
                >
                  So sánh gói vay công khai
                </h1>
              </div>
              <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                Đối chiếu 2–3 gói vay đang công bố trên danh mục v2 theo mã gói,
                phiên bản công bố, lãi suất năm (%/năm), hạn mức VND, kỳ hạn và
                phương thức trả nợ.
              </p>
            </div>

            <div className="ft-row">
              {packages.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setRemovedHiddenIds([]);
                    clearCompare();
                  }}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  Xóa tất cả
                </Button>
              )}
              {packages.length < 3 && (
                <Link to="/loans" className="ft-btn ft-btn-primary ft-btn-sm">
                  <Plus size={15} aria-hidden="true" />
                  Thêm gói từ Marketplace
                </Link>
              )}
            </div>
          </div>

          {removedHiddenIds.length > 0 && (
            <div className="ft-alert ft-alert-warning" role="status">
              <AlertTriangle size={18} aria-hidden="true" />
              <span>
                Đã tự động loại bỏ{' '}
                <strong>{removedHiddenIds.length}</strong> gói không còn công
                khai (chưa công bố, bị thu hồi hoặc tổ chức bị tạm khóa):{' '}
                <code>{removedHiddenIds.join(', ')}</code>.
              </span>
            </div>
          )}

          {loading ? (
            <LoadingState label="Đang đối chiếu danh sách gói vay công khai v2..." />
          ) : error ? (
            <ErrorState description={error} onRetry={loadComparison} />
          ) : packages.length === 0 ? (
            <EmptyState
              title="Chưa có gói vay nào trong danh sách so sánh"
              description="Chọn từ 2 đến 3 gói vay đang công bố tại Marketplace để xem bảng đối chiếu chi tiết."
              action={
                <Link to="/loans" className="ft-btn ft-btn-primary">
                  <Plus size={16} aria-hidden="true" />
                  Chọn gói từ Marketplace
                </Link>
              }
            />
          ) : packages.length < 2 ? (
            <div className="ft-stack-md">
              <div className="ft-alert ft-alert-info" role="status">
                <span>
                  Hiện chỉ có <strong>1 gói vay</strong> khả dụng để đối chiếu.
                  Vui lòng thêm ít nhất <strong>1 gói nữa</strong> từ
                  Marketplace để so sánh đủ 2–3 gói.
                </span>
              </div>

              {packages.map((pkg) => (
                <article
                  key={pkg.id}
                  className="ft-card ft-card-pad ft-stack-md"
                  style={{ maxWidth: 560 }}
                >
                  <div className="ft-row-between">
                    <span className="ft-row" style={{ fontWeight: 600 }}>
                      <Building2 size={16} aria-hidden="true" />
                      {pkg.organizationName ?? pkg.organizationId}
                    </span>
                    <Badge tone="neutral">
                      {REPAYMENT_LABEL[pkg.repaymentMethod]}
                    </Badge>
                  </div>
                  <h2 style={{ margin: 0, fontSize: '1.25rem' }}>{pkg.name}</h2>
                  <div
                    style={{
                      fontSize: '0.8125rem',
                      color: 'var(--ft-text-muted)',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    Mã gói: <code>{pkg.id}</code> · Phiên bản:{' '}
                    <code>{pkg.packageVersionId}</code>
                  </div>
                  <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                    Lãi suất:{' '}
                    <strong className="tabular-nums">
                      {pkg.annualInterestPct}%/năm
                    </strong>{' '}
                    • Hạn mức:{' '}
                    <strong className="tabular-nums">
                      {formatVnd(pkg.minAmountVnd)} –{' '}
                      {formatVnd(pkg.maxAmountVnd)}
                    </strong>{' '}
                    • Kỳ hạn:{' '}
                    <strong className="tabular-nums">
                      {pkg.minTermMonths} – {pkg.maxTermMonths} tháng
                    </strong>
                  </p>
                  <div className="ft-row">
                    <Link to="/loans" className="ft-btn ft-btn-primary ft-btn-sm">
                      <Plus size={15} aria-hidden="true" />
                      Thêm gói thứ 2 để so sánh
                    </Link>
                    <Link
                      to={`/loans/${encodeURIComponent(pkg.id)}`}
                      className="ft-btn ft-btn-outline ft-btn-sm"
                    >
                      Xem chi tiết
                    </Link>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => removePackage(pkg.id)}
                    >
                      <X size={15} aria-hidden="true" />
                      Bỏ chọn
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div
              className="ft-table-wrap"
              tabIndex={0}
              aria-label="Bảng so sánh chi tiết các gói vay"
            >
              <table className="ft-table" style={{ minWidth: 720 }}>
                <caption className="sr-only">
                  So sánh {packages.length} gói vay công khai v2
                </caption>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: 210 }}>
                      Tiêu chí đối chiếu
                    </th>
                    {packages.map((pkg) => (
                      <th
                        key={pkg.id}
                        scope="col"
                        style={{ textTransform: 'none' }}
                      >
                        <div className="ft-stack-sm" style={{ gap: 6 }}>
                          <div className="ft-row-between">
                            <Link
                              to={`/loans/${encodeURIComponent(pkg.id)}`}
                              style={{
                                color: 'var(--ft-navy)',
                                fontSize: '1rem',
                              }}
                            >
                              {pkg.name}
                            </Link>
                            <button
                              type="button"
                              className="ft-btn ft-btn-ghost ft-btn-sm"
                              aria-label={`Bỏ gói ${pkg.name} khỏi so sánh`}
                              onClick={() => removePackage(pkg.id)}
                            >
                              <X size={15} aria-hidden="true" />
                            </button>
                          </div>
                          <span
                            style={{
                              fontSize: '0.8125rem',
                              fontWeight: 500,
                              color: 'var(--ft-text-secondary)',
                            }}
                          >
                            {pkg.organizationName ?? pkg.organizationId}
                          </span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Tổ chức cung cấp</th>
                    {packages.map((pkg) => (
                      <td key={pkg.id}>
                        <div className="ft-stack-sm" style={{ gap: 4 }}>
                          <strong>
                            {pkg.organizationName ?? pkg.organizationId}
                          </strong>
                          <span
                            style={{
                              fontSize: '0.75rem',
                              color: 'var(--ft-text-muted)',
                            }}
                          >
                            <code>{pkg.organizationId}</code>
                          </span>
                        </div>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Mã gói (Package ID)</th>
                    {packages.map((pkg) => (
                      <td key={pkg.id} style={{ overflowWrap: 'anywhere' }}>
                        <code>{pkg.id}</code>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Phiên bản công bố</th>
                    {packages.map((pkg) => (
                      <td key={pkg.id} style={{ overflowWrap: 'anywhere' }}>
                        <code>{pkg.packageVersionId}</code>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Lãi suất năm</th>
                    {packages.map((pkg) => (
                      <td key={pkg.id}>
                        <strong
                          className="tabular-nums"
                          style={{
                            fontSize: '1.0625rem',
                            color: 'var(--ft-primary)',
                          }}
                        >
                          {pkg.annualInterestPct}%/năm
                        </strong>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Hạn mức vay (VND)</th>
                    {packages.map((pkg) => (
                      <td key={pkg.id} className="tabular-nums">
                        {formatVnd(pkg.minAmountVnd)} –{' '}
                        {formatVnd(pkg.maxAmountVnd)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Kỳ hạn vay</th>
                    {packages.map((pkg) => (
                      <td key={pkg.id} className="tabular-nums">
                        {pkg.minTermMonths} – {pkg.maxTermMonths} tháng
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Phương thức trả</th>
                    {packages.map((pkg) => (
                      <td key={pkg.id}>
                        {REPAYMENT_LABEL[pkg.repaymentMethod]}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Thao tác</th>
                    {packages.map((pkg) => (
                      <td key={pkg.id}>
                        <div className="ft-stack-sm">
                          <Link
                            to={`/loans/${encodeURIComponent(pkg.id)}`}
                            className="ft-btn ft-btn-outline ft-btn-sm"
                          >
                            Ước tính &amp; Chi tiết
                          </Link>
                          <Link
                            to={`/app-guide?packageId=${encodeURIComponent(pkg.id)}`}
                            className="ft-btn ft-btn-primary ft-btn-sm"
                          >
                            <Smartphone size={14} aria-hidden="true" />
                            Mở iOS
                          </Link>
                        </div>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
