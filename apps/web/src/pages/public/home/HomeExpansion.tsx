import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Blocks,
  Building2,
  Calculator,
  ClipboardCheck,
  CodeXml,
  FileCheck2,
  Fingerprint,
  HeartPulse,
  Network,
  ShieldCheck,
  Smartphone,
  UserRound,
  UsersRound,
  Wallet,
} from 'lucide-react';
import { formatCompactVnd, formatVnd } from '../../../utils/format';
import { estimateV2Payment } from '../../../utils/v2Estimator';
import type { V2RepaymentMethod } from '../../../types/v2Phase04';
import './home-expansion.css';

const limits = {
  minAmountVnd: 5_000_000,
  maxAmountVnd: 300_000_000,
  minTermMonths: 6,
  maxTermMonths: 72,
};

function RangeField({
  id,
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (number: number) => string;
  onChange: (number: number) => void;
}) {
  const progress = `${(100 * (value - min)) / (max - min)}%`;
  return (
    <div className="ft-hx-range">
      <div>
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>{format(value)}</output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={format(value)}
        style={{ '--hx-range': progress } as CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <div className="ft-hx-range-limits" aria-hidden="true">
        <span>{format(min)}</span>
        <span>{format(max)}</span>
      </div>
    </div>
  );
}

export function HomeLoanCalculator() {
  const [amount, setAmount] = useState(50_000_000);
  const [months, setMonths] = useState(24);
  const [rate, setRate] = useState(12);
  const [method, setMethod] = useState<V2RepaymentMethod>('AMORTIZED_FIXED');
  const quote = estimateV2Payment(
    { ...limits, annualInterestPct: rate, repaymentMethod: method },
    amount,
    months,
  );
  const result = quote.ok ? quote.data : null;
  const filters = new URLSearchParams({
    amountVnd: String(amount),
    termMonths: String(months),
    maxAnnualInterestPct: String(rate),
    repaymentMethod: method,
  });
  const interestPercent = result
    ? (100 * result.totalInterestVnd) / (amount + result.totalInterestVnd)
    : 0;
  return (
    <section
      className="ft-hx-section ft-hx-calculator"
      aria-labelledby="home-calculator-title"
      id="home-calculator"
    >
      <div className="ft-container">
        <header className="ft-hx-heading">
          <Calculator size={23} aria-hidden="true" />
          <h2 id="home-calculator-title">Lên kế hoạch trước khi vay</h2>
          <p>Ước tính khoản trả, tổng lãi và tìm gói vay theo nhu cầu.</p>
        </header>
        <div className="ft-hx-calculator-grid">
          <div className="ft-hx-controls">
            <RangeField
              id="home-calc-amount"
              label="Số tiền muốn vay"
              value={amount}
              min={limits.minAmountVnd}
              max={limits.maxAmountVnd}
              step={1_000_000}
              format={formatVnd}
              onChange={setAmount}
            />
            <RangeField
              id="home-calc-term"
              label="Kỳ hạn vay"
              value={months}
              min={limits.minTermMonths}
              max={limits.maxTermMonths}
              step={1}
              format={(value) => `${value} tháng`}
              onChange={setMonths}
            />
            <RangeField
              id="home-calc-rate"
              label="Lãi suất năm tham khảo"
              value={rate}
              min={0}
              max={30}
              step={0.5}
              format={(value) => `${value.toLocaleString('vi-VN')}%`}
              onChange={setRate}
            />
            <label className="ft-hx-method" htmlFor="home-calc-method">
              Phương thức trả nợ
              <select
                id="home-calc-method"
                value={method}
                onChange={(event) =>
                  setMethod(event.target.value as V2RepaymentMethod)
                }
              >
                <option value="AMORTIZED_FIXED">Trả góp đều</option>
                <option value="EQUAL_PRINCIPAL">Trả gốc đều</option>
              </select>
            </label>
          </div>
          {result && (
            <div className="ft-hx-estimate">
              <div className="ft-hx-estimate-breakdown">
                <div
                  className="ft-hx-donut"
                  style={
                    { '--hx-interest': `${interestPercent}%` } as CSSProperties
                  }
                  aria-hidden="true"
                >
                  <div>
                    <small>Tổng phải trả</small>
                    <strong>{formatCompactVnd(result.totalPaidVnd)}</strong>
                  </div>
                </div>
                <dl className="ft-hx-money">
                  <div>
                    <dt>
                      <i /> Tiền gốc
                    </dt>
                    <dd>{formatVnd(amount)}</dd>
                  </div>
                  <div>
                    <dt>
                      <i /> Tổng tiền lãi
                    </dt>
                    <dd>{formatVnd(result.totalInterestVnd)}</dd>
                  </div>
                  <div>
                    <dt>Tổng phải trả</dt>
                    <dd>{formatVnd(result.totalPaidVnd)}</dd>
                  </div>
                </dl>
              </div>
              <div className="ft-hx-monthly" aria-live="polite">
                <span>
                  {method === 'EQUAL_PRINCIPAL'
                    ? 'Khoản trả kỳ đầu và kỳ cuối'
                    : 'Khoản trả hàng tháng dự kiến'}
                </span>
                <strong>
                  {formatVnd(result.firstMonthVnd)}
                  {method === 'EQUAL_PRINCIPAL' && (
                    <>
                      {' '}
                      <ArrowRight size={18} aria-hidden="true" />{' '}
                      {formatVnd(result.lastMonthVnd)}
                    </>
                  )}
                </strong>
                {method === 'EQUAL_PRINCIPAL' && (
                  <small>Khoản trả giảm dần theo dư nợ.</small>
                )}
              </div>
              <Link
                className="ft-home-btn ft-home-btn-emerald"
                to={`/loans?${filters}`}
              >
                Tìm gói vay phù hợp <ArrowRight size={18} aria-hidden="true" />
              </Link>
              <p className="ft-hx-note">
                Kết quả tham khảo theo thông số bạn chọn, chưa gồm phí phát
                sinh.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

const ecosystem = [
  {
    title: 'Người vay',
    label: 'Tìm và nộp hồ sơ',
    description:
      'Khám phá gói vay, xác minh danh tính và theo dõi hồ sơ trên iOS.',
    icon: UserRound,
    x: 300,
    y: 47,
  },
  {
    title: 'Tổ chức cho vay',
    label: 'Công bố và xét hồ sơ',
    description:
      'Quản lý điều kiện gói vay, xem hồ sơ được bàn giao và quyết định cấp vốn.',
    icon: Building2,
    x: 490,
    y: 127,
  },
  {
    title: 'Soroban',
    label: 'Thực thi quy tắc',
    description:
      'Kiểm tra điểm sàn và các điều kiện đã chốt trong chính sách gói vay.',
    icon: CodeXml,
    x: 490,
    y: 267,
  },
  {
    title: 'Stellar',
    label: 'Đối chiếu bằng chứng',
    description:
      'Ghi nhận bằng chứng của sự kiện được hỗ trợ trên Stellar Testnet khi được cấu hình.',
    icon: Blocks,
    x: 300,
    y: 347,
  },
  {
    title: 'Thẩm định',
    label: 'Tổng hợp và xét hồ sơ',
    description:
      'Đối chiếu các nguồn đã được cấp quyền và chuẩn bị báo cáo thẩm định.',
    icon: ClipboardCheck,
    x: 110,
    y: 267,
  },
  {
    title: 'FinTrust Score',
    label: 'Đánh giá tài chính',
    description:
      'Tổng hợp điểm dòng tiền và khả năng trả nợ từ dữ liệu đủ điều kiện.',
    icon: HeartPulse,
    x: 110,
    y: 127,
  },
];

function HomeEcosystem() {
  const [selected, setSelected] = useState(0);
  const [visible, setVisible] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.18 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const point = ecosystem[selected];
  return (
    <section
      className="ft-hx-section ft-hx-ecosystem"
      id="home-ecosystem"
      aria-labelledby="home-ecosystem-title"
    >
      <div className="ft-container ft-hx-ecosystem-grid">
        <div className="ft-hx-eco-copy">
          <span className="ft-hx-kicker">
            <Network size={17} aria-hidden="true" /> Hệ sinh thái FinTrust
          </span>
          <h2 id="home-ecosystem-title">
            Một nền tảng.
            <br />
            Nhiều kết nối.
          </h2>
          <p>
            Từ tìm gói vay đến thẩm định, mỗi thành phần có vai trò rõ ràng
            trong hành trình của hồ sơ.
          </p>
          <div className="ft-hx-eco-detail" aria-live="polite">
            <strong>{point.title}</strong>
            <p>{point.description}</p>
          </div>
        </div>
        <div className="ft-hx-network" ref={ref} data-visible={visible}>
          <svg
            viewBox="0 0 600 394"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <ellipse
              cx="300"
              cy="197"
              rx="196"
              ry="150"
              className="ft-hx-orbit"
            />
            {ecosystem.map(({ title, x, y }, index) => (
              <g key={title}>
                <path
                  pathLength="1"
                  d={`M300 197 L${x} ${y}`}
                  className={selected === index ? 'is-active' : ''}
                  style={{ '--hx-index': index } as CSSProperties}
                />
                {selected === index && (
                  <path d={`M300 197 L${x} ${y}`} className="ft-hx-data-flow" />
                )}
              </g>
            ))}
          </svg>
          <span className="ft-hx-network-hub" aria-label="FinTrust ở trung tâm">
            F
          </span>
          {ecosystem.map(({ title, label, icon: Icon, x, y }, index) => (
            <button
              key={title}
              type="button"
              style={
                {
                  left: `${x / 6}%`,
                  top: `${y / 3.94}%`,
                  '--hx-index': index,
                } as CSSProperties
              }
              aria-pressed={index === selected}
              onClick={() => setSelected(index)}
              onFocus={() => setSelected(index)}
              onPointerEnter={(event) => {
                if (event.pointerType === 'mouse') setSelected(index);
              }}
            >
              <Icon size={18} aria-hidden="true" />
              <span>
                <strong>{title}</strong>
                <small>{label}</small>
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function HomeTechnology() {
  const [updated, setUpdated] = useState(false);
  const debtCapacity = 85;
  const savings = 85;
  const reserve = updated ? 65 : 100;
  const stability = 100;
  const total = Math.round(0.30 * debtCapacity + 0.25 * savings + 0.25 * reserve + 0.20 * stability);
  return (
    <section
      className="ft-hx-section ft-hx-tech"
      id="home-technology"
      aria-labelledby="home-technology-title"
    >
      <div className="ft-container">
        <header className="ft-hx-heading">
          <h2 id="home-technology-title">Công nghệ đứng sau mỗi quyết định.</h2>
          <p>
            Từ cách tính điểm đến bằng chứng, mỗi công cụ phụ trách một phần của
            quy trình.
          </p>
        </header>
        <div className="ft-hx-bento">
          <article className="ft-hx-tech-card ft-hx-score">
            <HeartPulse aria-hidden="true" />
            <h3>FinTrust Score (FTS)</h3>
            <p>Đánh giá trên thang 100 từ khả năng trả nợ, tích lũy, dự phòng và độ ổn định thu nhập.</p>
            <svg
              viewBox="0 0 200 110"
              role="img"
              aria-label={`Điểm minh họa ${total} trên 100`}
            >
              <path
                d="M20 98 A80 80 0 0 1 180 98"
                fill="none"
                stroke="#cbece0"
                strokeWidth="15"
                strokeLinecap="round"
              />
              <path
                d="M20 98 A80 80 0 0 1 180 98"
                pathLength="100"
                fill="none"
                stroke="#087656"
                strokeWidth="15"
                strokeLinecap="round"
                strokeDasharray={`${total} 100`}
              />
              <text x="100" y="78" textAnchor="middle">
                {total}
              </text>
              <text
                className="ft-hx-gauge-scale"
                x="100"
                y="101"
                textAnchor="middle"
              >
                / 100
              </text>
            </svg>
            <div className="ft-hx-bars">
              {[
                ['Khả năng trả nợ', debtCapacity],
                ['Khả năng tích lũy', savings],
                ['Quỹ dự phòng', reserve],
                ['Ổn định thu nhập', stability],
              ].map(([label, score]) => (
                <div key={label}>
                  <span>{label}</span>
                  <meter
                    min={0}
                    max={100}
                    value={Number(score)}
                    aria-label={String(label)}
                  />
                  <strong>{score}</strong>
                </div>
              ))}
            </div>
            <div className="ft-hx-score-foot">
              <small>Dữ liệu minh họa · trọng số 30/25/25/20</small>
              <button
                type="button"
                aria-pressed={updated}
                onClick={() => setUpdated(!updated)}
              >
                {updated ? 'Điểm ban đầu' : 'Thử đổi quỹ dự phòng'}
              </button>
            </div>
          </article>
          <article className="ft-hx-tech-card ft-hx-proof">
            <ShieldCheck aria-hidden="true" />
            <h3>Xác minh bằng chứng</h3>
            <p>Backend tạo mã băm và đối chiếu bằng chứng đã ghi nhận.</p>
            <ol className="ft-hx-proof-track">
              <li>
                <Fingerprint aria-hidden="true" />
                Tạo mã băm
              </li>
              <li>
                <Blocks aria-hidden="true" />
                Ghi Testnet
              </li>
              <li>
                <BadgeCheck aria-hidden="true" />
                Đối chiếu
              </li>
            </ol>
          </article>
          <article className="ft-hx-tech-card ft-hx-contract">
            <CodeXml aria-hidden="true" />
            <h3>Soroban Smart Contract</h3>
            <p>Áp dụng đúng phiên bản chính sách đã khóa cho hồ sơ.</p>
            <div
              className="ft-hx-terminal"
              aria-label="Ví dụ kiểm tra điểm sàn"
            >
              <span>Ví dụ kiểm tra điểm sàn</span>
              <code>FTS &nbsp;{total} &nbsp;≥ &nbsp;80</code>
              <strong>
                {total >= 80
                  ? 'Đạt điều kiện điểm sàn'
                  : 'Chưa đạt điều kiện điểm sàn'}
              </strong>
            </div>
          </article>
          <article className="ft-hx-tech-card ft-hx-digital">
            <FileCheck2 aria-hidden="true" />
            <h3>Hồ sơ vay số</h3>
            <p>
              Từ xác minh danh tính đến thẩm định, từng mốc được lưu để người
              vay và bên có quyền theo dõi.
            </p>
            <ol>
              <li>Xác minh</li>
              <li>Nộp hồ sơ</li>
              <li>Thẩm định</li>
              <li>Theo dõi</li>
            </ol>
          </article>
        </div>
      </div>
    </section>
  );
}

const team: {
  area: string;
  name?: string;
  portrait?: string;
  link?: string;
}[] = [
  { area: 'Sản phẩm & tài chính' },
  { area: 'Nền tảng & dữ liệu' },
  { area: 'Blockchain & kiểm thử' },
  { area: 'Thiết kế trải nghiệm' },
];

export function HomeTeam() {
  return (
    <section
      id="home-team"
      className="ft-hx-section ft-hx-team"
      aria-labelledby="home-team-title"
    >
      <div className="ft-container">
        <div className="ft-hx-team-intro">
          <header className="ft-hx-heading">
            <h2 id="home-team-title">Những người xây dựng FinTrust.</h2>
            <p>
              FinTrust kết hợp tài chính, dữ liệu và thiết kế để người vay dễ
              hiểu điều kiện vay và theo dõi hồ sơ của mình.
            </p>
          </header>
          <p className="ft-hx-note">
            Thông tin thành viên sẽ được bổ sung khi công bố.
          </p>
        </div>
        <div className="ft-hx-team-grid">
          {team.map(({ area, name, portrait, link }) => (
            <article key={area}>
              <div className="ft-hx-team-portrait">
                {portrait ? (
                  <img src={portrait} alt={name ?? ''} loading="lazy" />
                ) : (
                  <UserRound size={68} strokeWidth={1} aria-hidden="true" />
                )}
              </div>
              <div>
                <h3>{area}</h3>
                {name && <p>{link ? <a href={link}>{name}</a> : name}</p>}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function HomeIOSShowcase() {
  return (
    <section
      id="home-ios"
      className="ft-hx-section ft-hx-ios"
      aria-labelledby="home-ios-title"
    >
      <div className="ft-container ft-hx-ios-grid">
        <div>
          <header className="ft-hx-heading">
            <h2 id="home-ios-title">Tài chính trong tầm tay.</h2>
            <p>Khám phá FinTrust trên iOS.</p>
          </header>
          <ul>
            <li>
              <HeartPulse aria-hidden="true" /> Xem điểm và thành phần FTS.
            </li>
            <li>
              <FileCheck2 aria-hidden="true" /> Nộp hồ sơ và theo dõi kết quả
              xét duyệt.
            </li>
            <li>
              <Wallet aria-hidden="true" /> Xem khoản vay và lịch thanh toán.
            </li>
          </ul>
          <Link to="/app-guide" className="ft-home-btn ft-home-btn-emerald">
            <Smartphone size={18} aria-hidden="true" /> Hướng dẫn cài đặt iOS{' '}
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </div>
        <div
          className="ft-hx-phones"
          role="group"
          aria-label="Minh họa các màn hình FinTrust iOS"
        >
          <div className="ft-hx-phone phone-secondary">
            <img
              src="/images/home-ios-application.webp"
              width={440}
              height={540}
              alt="Ảnh chụp hồ sơ demo trên FinTrust iOS, hiển thị bước xét duyệt và bằng chứng Stellar."
              decoding="async"
            />
            <span>Ảnh chụp từ bản demo iOS</span>
          </div>
          <div className="ft-hx-phone phone-primary" aria-hidden="true">
            <i />
            <div className="ft-hx-phone-body">
              <strong>FinTrust</strong>
              <div className="ft-hx-phone-score">
                <HeartPulse size={27} />
                <span>FinTrust Score</span>
                <b>
                  87<small> / 100</small>
                </b>
              </div>
              <p>Điểm sức khỏe tài chính</p>
              <p>Khoản vay của bạn</p>
              <p>Lịch thanh toán</p>
            </div>
          </div>
          <span className="ft-hx-phone-caption">
            FTS minh họa · Hồ sơ demo iOS
          </span>
        </div>
      </div>
    </section>
  );
}

export function HomePartnerDetails() {
  return (
    <div className="ft-hx-partner">
      <div>
        <h3>Cùng mở rộng cơ hội tài chính.</h3>
        <p>
          Tiếp cận người vay, công bố gói vay và quản lý hồ sơ trong cổng tổ
          chức. FinTrust hỗ trợ thẩm định và đối chiếu bằng chứng.
        </p>
        <Link className="ft-home-btn ft-home-btn-emerald" to="/lenders">
          Khám phá các tổ chức cho vay{' '}
          <ArrowRight size={18} aria-hidden="true" />
        </Link>
      </div>
      <div className="ft-hx-partner-mark" aria-hidden="true">
        <Building2 size={106} strokeWidth={0.65} />
        <UsersRound size={35} strokeWidth={1.3} />
      </div>
    </div>
  );
}

export function HomeContactCard() {
  return (
    <aside className="ft-hx-contact" id="home-contact">
      <Smartphone size={25} aria-hidden="true" />
      <strong>Cần hướng dẫn sử dụng?</strong>
      <p>
        Xem cách cài đặt, xác minh danh tính và nộp hồ sơ trên FinTrust iOS.
      </p>
      <Link className="ft-home-text-link" to="/app-guide">
        Mở hướng dẫn <ArrowRight size={17} aria-hidden="true" />
      </Link>
    </aside>
  );
}

export function HomeExpansion() {
  return (
    <>
      <HomeLoanCalculator />
      <HomeEcosystem />
      <HomeTechnology />
    </>
  );
}
