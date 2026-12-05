import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { PublicLayout } from '../../layouts/PublicLayout';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import type { V2PublicPackage } from '../../types/v2Phase04';
import { Button } from '../../components/Button';
import { V2PackageCard } from '../../components/V2PackageCard';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/StateBlocks';
import { DemoDataBadge } from '../../components/StatusBadge';

const FAQ_ITEMS = [
  {
    q: 'FinTrust có trực tiếp cho vay hay phê duyệt tín dụng không?',
    a: 'Không. FinTrust đóng vai trò trung gian kết nối khách hàng với các tổ chức cho vay minh bạch. Mọi quyết định xét duyệt thuộc về tổ chức cung cấp gói vay.',
  },
  {
    q: 'Tại sao hồ sơ vay lại gửi trên ứng dụng iOS mà không nộp trực tiếp trên Web?',
    a: 'Trong bản trình diễn FinTrust, Web giúp khách tìm kiếm, so sánh và ước tính khoản trả; đồng thời cung cấp cổng đăng nhập riêng cho tổ chức cho vay và quản trị nền tảng. Luồng người vay nộp đơn được thực hiện trên ứng dụng iOS SwiftUI.',
  },
  {
    q: 'Điểm sức khỏe tài chính (FHS) có ý nghĩa gì?',
    a: 'FHS (Financial Health Score, thang 0–1000) là chỉ số tổng hợp minh họa khả năng cân đối dòng tiền và kỷ luật tài chính. Trong bản prototype này, điểm FHS và các tiêu chí đánh giá đều là dữ liệu giả lập.',
  },
  {
    q: 'Công cụ ước tính khoản trả có phải là cam kết lãi suất và hạn mức không?',
    a: 'Không. Kết quả ước tính sử dụng công thức trả góp đều theo dư nợ giảm dần để minh họa chi phí tham khảo, không phải cam kết cấp tín dụng chính thức.',
  },
];

export function HomePage() {
  const [keyword, setKeyword] = useState('');
  const [featured, setFeatured] = useState<V2PublicPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const navigate = useNavigate();

  const loadFeatured = async () => {
    setLoading(true);
    setError(null);
    const res = await v2Phase04Client.public.listPackages({ sort: 'RATE_ASC' });
    if (res.ok) {
      setFeatured(res.data.slice(0, 3));
    } else {
      setError(res.error.message);
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadFeatured();
  }, []);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = keyword.trim();
    navigate(trimmed ? `/loans?q=${encodeURIComponent(trimmed)}` : '/loans');
  };

  return (
    <PublicLayout>
      {/* Hero */}
      <section
        style={{
          background:
            'linear-gradient(135deg, #0F172A 0%, #1E293B 60%, #064E3B 100%)',
          color: '#FFFFFF',
          paddingBlock: '56px',
        }}
      >
        <div className="ft-container">
          <div className="ft-stack-lg" style={{ maxWidth: 760 }}>
            <div className="ft-row">
              <DemoDataBadge label="FinTrust • Dữ liệu tổng hợp" />
            </div>

            <h1
              style={{
                margin: 0,
                fontSize: 'clamp(1.75rem, 4vw, 2.75rem)',
                lineHeight: 1.2,
                letterSpacing: '-0.02em',
              }}
            >
              Tìm gói vay minh bạch, ước tính khoản trả rõ ràng trước khi nộp hồ
              sơ
            </h1>

            <p
              style={{
                margin: 0,
                fontSize: '1.0625rem',
                color: '#CBD5E1',
                maxWidth: 640,
              }}
            >
              FinTrust giúp bạn tra cứu hạn mức, lãi suất năm và điều kiện từ các
              tổ chức cho vay đã xác minh, ước tính chi phí hàng tháng và tiếp
              tục gửi hồ sơ mẫu trên ứng dụng iOS.
            </p>

            <form
              onSubmit={handleSearchSubmit}
              className="ft-card"
              style={{
                padding: 8,
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                backgroundColor: '#FFFFFF',
              }}
              role="search"
              aria-label="Tìm nhanh gói vay"
            >
              <label htmlFor="home-search-input" className="sr-only">
                Từ khóa gói vay hoặc tên tổ chức
              </label>
              <input
                id="home-search-input"
                type="search"
                className="ft-input"
                style={{ flex: '1 1 240px', border: 'none' }}
                placeholder="Nhập tên gói vay hoặc tổ chức (vd: tiêu dùng, Hải Đăng)..."
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
              <Button type="submit" size="md">
                <Search size={18} aria-hidden="true" />
                Tìm gói vay
              </Button>
            </form>

            <div className="ft-row" style={{ gap: 16 }}>
              <Link to="/loans" style={{ color: '#A7F3D0', fontWeight: 600 }}>
                Xem toàn bộ Marketplace →
              </Link>
              <Link
                to="/app-guide"
                style={{ color: '#E2E8F0', fontWeight: 500 }}
              >
                Hướng dẫn mở ứng dụng iOS
              </Link>
              <Link to="/login" style={{ color: '#E2E8F0', fontWeight: 500 }}>
                Đăng nhập Tổ chức / Quản trị
              </Link>
              <Link to="/register" style={{ color: '#E2E8F0', fontWeight: 500 }}>
                Đăng ký chủ tổ chức
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Packages */}
      <section className="ft-container" style={{ paddingTop: 48 }}>
        <div className="ft-stack-md">
          <div className="ft-row-between">
            <div className="ft-stack-sm" style={{ gap: 4 }}>
              <h2 style={{ margin: 0, fontSize: '1.5rem' }}>
                Gói vay công khai nổi bật
              </h2>
              <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                Đồng bộ trực tiếp từ cùng danh mục Marketplace của FinTrust.
              </p>
            </div>
            <Link to="/loans" className="ft-btn ft-btn-outline ft-btn-sm">
              Tất cả gói vay
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>

          {loading ? (
            <LoadingState label="Đang tải gói vay nổi bật..." />
          ) : error ? (
            <ErrorState description={error} onRetry={loadFeatured} />
          ) : featured.length === 0 ? (
            <EmptyState
              title="Hiện chưa có gói vay công khai"
              description="Vui lòng kiểm tra lại trong Marketplace hoặc chuyển sang cổng Lender để công bố gói mẫu."
            />
          ) : (
            <div className="ft-grid ft-grid-3">
              {featured.map((pkg) => (
                <V2PackageCard key={pkg.id} pkg={pkg} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Process 4 Steps */}
      <section className="ft-container" style={{ paddingTop: 48 }}>
        <div className="ft-stack-md">
          <h2 style={{ margin: 0, fontSize: '1.5rem' }}>
            Quy trình trải nghiệm FinTrust
          </h2>
          <div className="ft-grid ft-grid-4">
            {[
              {
                step: 'Bước 1',
                title: 'Tìm kiếm & Lọc gói',
                desc: 'Tra cứu theo số tiền, kỳ hạn, lãi suất năm và tổ chức cho vay đang hoạt động.',
              },
              {
                step: 'Bước 2',
                title: 'Ước tính khoản trả',
                desc: 'Tính tiền trả hàng tháng và tổng lãi minh họa trước khi quyết định gửi hồ sơ.',
              },
              {
                step: 'Bước 3',
                title: 'Gửi hồ sơ trên iOS',
                desc: 'Mở ứng dụng iOS Simulator, chọn hồ sơ người vay mẫu và gửi đơn kèm mã theo dõi.',
              },
              {
                step: 'Bước 4',
                title: 'Tổ chức tiếp nhận',
                desc: 'Lender xem hồ sơ mới ngay trên Web Portal, đối chiếu FHS và cập nhật tiến độ.',
              },
            ].map((item) => (
              <div key={item.step} className="ft-card ft-card-pad ft-stack-sm">
                <span
                  style={{
                    fontSize: '0.8125rem',
                    fontWeight: 700,
                    color: 'var(--ft-primary)',
                    textTransform: 'uppercase',
                  }}
                >
                  {item.step}
                </span>
                <h3 style={{ margin: 0, fontSize: '1.0625rem' }}>
                  {item.title}
                </h3>
                <p
                  style={{
                    margin: 0,
                    fontSize: '0.9375rem',
                    color: 'var(--ft-text-secondary)',
                  }}
                >
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FHS & Value Proposition */}
      <section className="ft-container" style={{ paddingTop: 48 }}>
        <div className="ft-grid ft-grid-2">
          <div className="ft-card ft-card-pad ft-stack-md">
            <div className="ft-row">
              <Sparkles
                size={22}
                color="var(--ft-primary)"
                aria-hidden="true"
              />
              <h2 style={{ margin: 0, fontSize: '1.375rem' }}>
                Điểm sức khỏe tài chính (FHS)
              </h2>
            </div>
            <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
              FHS giúp người vay hiểu mức độ sẵn sàng tài chính trong thang điểm
              từ <strong>0 đến 1.000</strong> trước khi nộp hồ sơ, đồng thời giúp
              tổ chức cho vay đối chiếu điều kiện tham chiếu một cách minh bạch.
            </p>
            <div className="ft-alert ft-alert-info">
              <span>
                <strong>Nhãn minh họa:</strong> Điểm FHS và kiểm tra điều kiện
                trong bản demo được đọc từ fixture giả lập, không sử dụng dữ
                liệu CIC hay ngân hàng thật.
              </span>
            </div>
          </div>

          <div className="ft-card ft-card-pad ft-stack-md">
            <div className="ft-row">
              <ShieldCheck
                size={22}
                color="var(--ft-primary)"
                aria-hidden="true"
              />
              <h2 style={{ margin: 0, fontSize: '1.375rem' }}>
                Minh bạch quyền &amp; nguồn dữ liệu
              </h2>
            </div>
            <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
              Mỗi gói vay công khai đều gắn với tổ chức đã được Quản trị nền
              tảng xác minh. Nếu một tổ chức bị tạm khóa hoặc gói hết hạn, hệ
              thống tự động ẩn khỏi danh mục tìm kiếm.
            </p>
            <div className="ft-row">
              <Link to="/app-guide" className="ft-btn ft-btn-outline ft-btn-sm">
                <Smartphone size={16} aria-hidden="true" />
                Xem hướng dẫn ứng dụng iOS
              </Link>
              <Link to="/login" className="ft-btn ft-btn-ghost ft-btn-sm">
                Đăng nhập Tổ chức / Quản trị
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="ft-container" style={{ paddingTop: 48 }}>
        <div className="ft-stack-md">
          <h2 style={{ margin: 0, fontSize: '1.5rem' }}>Câu hỏi thường gặp</h2>
          <div className="ft-stack-sm">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="ft-card">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    style={{
                      width: '100%',
                      background: 'transparent',
                      border: 'none',
                      padding: '16px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      textAlign: 'left',
                      fontWeight: 600,
                      fontSize: '1rem',
                      cursor: 'pointer',
                    }}
                  >
                    <span>{item.q}</span>
                    {isOpen ? (
                      <ChevronUp size={18} aria-hidden="true" />
                    ) : (
                      <ChevronDown size={18} aria-hidden="true" />
                    )}
                  </button>
                  {isOpen && (
                    <div
                      style={{
                        padding: '0 20px 18px',
                        color: 'var(--ft-text-secondary)',
                        borderTop: '1px solid var(--ft-border)',
                        paddingTop: 14,
                      }}
                    >
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
