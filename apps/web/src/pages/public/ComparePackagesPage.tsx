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
import { apiClient } from '../../services/apiClient';
import type { PublicPackage } from '../../types/contracts';
import {
  formatAnnualRate,
  formatDate,
  formatVnd,
  labelOrgKind,
} from '../../utils/format';
import { filterComparePackages } from '../../utils/compare';
import { Button } from '../../components/Button';
import { Badge } from '../../components/StatusBadge';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/StateBlocks';

export function ComparePackagesPage() {
  const { selectedIds, removePackage, pruneToValidIds, clearCompare } =
    useCompare();
  const [publicPackages, setPublicPackages] = useState<PublicPackage[]>([]);
  const [removedHiddenIds, setRemovedHiddenIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadComparison = useCallback(async () => {
    setLoading(true);
    setError(null);

    const res = await apiClient.public.listPackages({ sort: 'NEWEST' });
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
                Đối chiếu 2–3 gói vay đang mở theo cùng cột lãi suất năm, hạn
                mức VND, kỳ hạn và điều kiện tham chiếu.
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
                khai (tạm dừng, hết hạn, đã đóng hoặc tổ chức bị tạm khóa):{' '}
                <code>{removedHiddenIds.join(', ')}</code>.
              </span>
            </div>
          )}

          {loading ? (
            <LoadingState label="Đang đối chiếu danh sách gói vay công khai..." />
          ) : error ? (
            <ErrorState description={error} onRetry={loadComparison} />
          ) : packages.length === 0 ? (
            <EmptyState
              title="Chưa có gói vay nào trong danh sách so sánh"
              description="Chọn từ 2 đến 3 gói vay đang công khai tại Marketplace để xem bảng đối chiếu chi tiết."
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
                      {pkg.organization.name}
                    </span>
                    <Badge tone="neutral">
                      {labelOrgKind(pkg.organization.kind)}
                    </Badge>
                  </div>
                  <h2 style={{ margin: 0, fontSize: '1.25rem' }}>{pkg.name}</h2>
                  <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                    Lãi suất:{' '}
                    <strong className="tabular-nums">
                      {formatAnnualRate(pkg.terms.annualRateBps)}
                    </strong>{' '}
                    • Hạn mức:{' '}
                    <strong className="tabular-nums">
                      {formatVnd(pkg.terms.minAmountVnd)} –{' '}
                      {formatVnd(pkg.terms.maxAmountVnd)}
                    </strong>
                  </p>
                  <div className="ft-row">
                    <Link to="/loans" className="ft-btn ft-btn-primary ft-btn-sm">
                      <Plus size={15} aria-hidden="true" />
                      Thêm gói thứ 2 để so sánh
                    </Link>
                    <Link
                      to={`/loans/${pkg.id}`}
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
                  So sánh {packages.length} gói vay công khai
                </caption>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: 200 }}>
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
                              to={`/loans/${pkg.id}`}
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
                            {pkg.organization.name}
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
                          <Link
                            to={`/lenders/${pkg.organization.id}`}
                            style={{ fontWeight: 600 }}
                          >
                            {pkg.organization.name}
                          </Link>
                          <div>
                            <Badge tone="neutral">
                              {labelOrgKind(pkg.organization.kind)}
                            </Badge>
                          </div>
                        </div>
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
                          {formatAnnualRate(pkg.terms.annualRateBps)}
                        </strong>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Hạn mức vay (VND)</th>
                    {packages.map((pkg) => (
                      <td key={pkg.id} className="tabular-nums">
                        {formatVnd(pkg.terms.minAmountVnd)} –{' '}
                        {formatVnd(pkg.terms.maxAmountVnd)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Kỳ hạn vay</th>
                    {packages.map((pkg) => (
                      <td key={pkg.id} className="tabular-nums">
                        {pkg.terms.minTermMonths} – {pkg.terms.maxTermMonths}{' '}
                        tháng
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">FHS tối thiểu (minh họa)</th>
                    {packages.map((pkg) => (
                      <td key={pkg.id} className="tabular-nums">
                        {pkg.terms.minFhs !== null
                          ? `${pkg.terms.minFhs} điểm`
                          : 'Không yêu cầu'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Phương thức trả</th>
                    {packages.map((pkg) => (
                      <td key={pkg.id}>Trả góp đều (dư nợ giảm dần)</td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Hiệu lực &amp; Hết hạn</th>
                    {packages.map((pkg) => (
                      <td key={pkg.id} className="tabular-nums">
                        {formatDate(pkg.publishedAt)} →{' '}
                        {formatDate(pkg.expiresAt)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Điều kiện tham chiếu</th>
                    {packages.map((pkg) => (
                      <td key={pkg.id}>
                        <ul
                          style={{
                            margin: 0,
                            paddingLeft: 18,
                            fontSize: '0.875rem',
                            color: 'var(--ft-text-secondary)',
                          }}
                        >
                          {pkg.terms.conditions.map((c) => (
                            <li key={c}>{c}</li>
                          ))}
                        </ul>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Thao tác</th>
                    {packages.map((pkg) => (
                      <td key={pkg.id}>
                        <div className="ft-stack-sm">
                          <Link
                            to={`/loans/${pkg.id}`}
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
