import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';
import { Badge } from './StatusBadge';
import type { V2BlockchainProof } from '../types/v2Phase06';
import { formatDateTime } from '../utils/format';

const STELLAR_TX_HASH_REGEX = /^[0-9a-f]{64}$/i;

/**
 * Returns the Stellar Explorer Testnet transaction URL strictly when:
 * - proof.status === 'CONFIRMED'
 * - proof.network === 'testnet'
 * - proof.txHash is a valid 64-character hex transaction hash
 */
export function buildStellarExplorerUrl(
  proof: V2BlockchainProof | null | undefined,
): string | null {
  if (!proof || proof.status !== 'CONFIRMED') return null;
  if (typeof proof.network !== 'string' || proof.network.trim().toLowerCase() !== 'testnet') {
    return null;
  }
  const hash = typeof proof.txHash === 'string' ? proof.txHash.trim() : '';
  if (!STELLAR_TX_HASH_REGEX.test(hash)) {
    return null;
  }
  return `https://stellar.expert/explorer/testnet/tx/${encodeURIComponent(hash)}`;
}

export function StellarProofSection({
  proof,
}: {
  proof?: V2BlockchainProof | null;
}) {
  if (!proof) {
    return null;
  }

  const explorerUrl = buildStellarExplorerUrl(proof);
  const networkLabel =
    proof.network?.trim().toLowerCase() === 'testnet'
      ? 'Stellar Testnet'
      : proof.network || 'Stellar';

  const statusConfig =
    proof.status === 'CONFIRMED'
      ? {
          label: 'Đã xác thực trên Stellar',
          tone: 'success' as const,
          icon: <CheckCircle2 size={18} color="var(--ft-success-text)" aria-hidden="true" />,
          description:
            'Dấu vân tay bằng chứng nộp hồ sơ đã được ghi nhận trên mạng Stellar, độc lập với tiến độ xét duyệt hồ sơ.',
        }
      : proof.status === 'PENDING'
        ? {
            label: 'Đang xác thực trên Stellar',
            tone: 'info' as const,
            icon: <Clock size={18} color="var(--ft-info-text)" aria-hidden="true" />,
            description:
              'Hệ thống đang ghi nhận bằng chứng nộp hồ sơ lên mạng Stellar. Quá trình này không làm gián đoạn việc xét duyệt hồ sơ.',
          }
        : {
            label: 'Chưa thể xác thực trên Stellar',
            tone: 'warning' as const,
            icon: <AlertCircle size={18} color="var(--ft-warning-text)" aria-hidden="true" />,
            description:
              'Chưa thể hoàn tất việc ghi nhận bằng chứng lên Stellar ở thời điểm này. Trạng thái này độc lập và không đồng nghĩa hồ sơ vay bị từ chối.',
          };

  return (
    <section
      className="ft-card ft-card-pad ft-stack-sm"
      aria-labelledby="stellar-proof-heading"
      data-testid="stellar-proof-section"
      style={{
        borderLeft:
          proof.status === 'CONFIRMED'
            ? '3px solid var(--ft-primary)'
            : proof.status === 'FAILED'
              ? '3px solid var(--ft-warning-text)'
              : '3px solid var(--ft-info-text)',
      }}
    >
      <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="ft-row" style={{ gap: 8 }}>
          <ShieldCheck size={18} color="var(--ft-primary)" aria-hidden="true" />
          <h3 id="stellar-proof-heading" style={{ margin: 0, fontSize: '1.0625rem' }}>
            Bằng chứng Stellar
          </h3>
        </div>
        <Badge tone={statusConfig.tone}>{statusConfig.label}</Badge>
      </div>

      <div className="ft-row" style={{ gap: 8, alignItems: 'flex-start' }}>
        <span style={{ marginTop: 2, flexShrink: 0 }}>{statusConfig.icon}</span>
        <p
          style={{
            margin: 0,
            fontSize: '0.875rem',
            color: 'var(--ft-text-secondary)',
            lineHeight: 1.55,
          }}
        >
          {statusConfig.description}
        </p>
      </div>

      <div
        className="ft-row-between"
        style={{
          flexWrap: 'wrap',
          gap: 12,
          paddingTop: 8,
          borderTop: '1px solid var(--ft-border)',
          fontSize: '0.8125rem',
          color: 'var(--ft-text-secondary)',
        }}
      >
        <div className="ft-row" style={{ gap: 16, flexWrap: 'wrap' }}>
          <span>
            Mạng lưới: <strong style={{ color: 'var(--ft-text)' }}>{networkLabel}</strong>
          </span>
          {proof.status === 'CONFIRMED' && proof.confirmedAt && (
            <span>
              Thời điểm xác thực:{' '}
              <strong style={{ color: 'var(--ft-text)' }} className="tabular-nums">
                {formatDateTime(proof.confirmedAt)}
              </strong>
            </span>
          )}
        </div>

        {explorerUrl && (
          <a
            href={explorerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="ft-btn ft-btn-outline ft-btn-sm"
            data-testid="stellar-explorer-link"
          >
            <ExternalLink size={14} aria-hidden="true" />
            <span>Xem giao dịch</span>
          </a>
        )}
      </div>
    </section>
  );
}
