import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AutoDisbursementProgress } from '../../components/AutoDisbursementProgress';
import type { V2Application } from '../../types/v2Phase06';
import { getInboxEventMeta } from '../../utils/lendingDemoMeta';

function makeAutoApp(overrides: Partial<V2Application> = {}): V2Application {
  return {
    id: 'bc8e271b-45b5-4336-8406-bb9b64b3b066',
    organizationId: 'afe8ae5a-2dde-4ede-92ee-7e45a282fb4e',
    packageId: '48eaaa92-0cc1-4f9e-95bd-4004cab2dde8',
    packageVersionId: 'e8c559fc-a0eb-49f5-9210-d676d9e44d2d',
    amountVnd: 10_000_000,
    termMonths: 12,
    status: 'DISBURSED',
    submittedAt: '2026-12-10T15:00:00.000Z',
    publicReason: null,
    disbursementMode: 'AUTO',
    lenderHandedOffAt: '2026-12-10T15:00:05.000Z',
    adjudication: {
      processingStatus: 'COMPLETE',
      outcome: 'CONTRACT_PASS',
      source: 'CONTRACT',
      reasonCodes: [],
    },
    decisions: {
      fintrust: {
        stage: 'FINTRUST',
        decision: 'APPROVE',
        source: 'CONTRACT_AUTOMATION',
        actorId: null,
        reason: null,
        decidedAt: '2026-12-10T15:00:05.000Z',
      },
      bank: {
        stage: 'BANK',
        decision: 'AGREE',
        source: 'BANK_DELEGATION',
        actorId: null,
        reason: null,
        decidedAt: '2026-12-10T15:00:06.000Z',
      },
    },
    payout: {
      status: 'DISBURSED',
      disbursedAmountVnd: 10_000_000,
      reference: 'FT-AUTO-01',
      accountMask: 'BIDV ****0001',
      confirmedAt: '2026-12-10T15:02:00.000Z',
    },
    ...overrides,
  };
}

describe('AUTO-01 UI progress, Contract auto-approval labels, and durable inbox events', () => {
  it('renders FinTrust tự động duyệt, Contract source, Giải ngân tự động, and disbursement result', () => {
    const html = renderToStaticMarkup(
      <AutoDisbursementProgress
        app={makeAutoApp()}
        inboxEvents={[
          {
            id: 'ev-1',
            applicationId: 'bc8e271b-45b5-4336-8406-bb9b64b3b066',
            event: 'LOAN_DISBURSED',
            reportId: null,
            createdAt: '2026-12-10T15:02:01.000Z',
            readAt: null,
          },
        ]}
      />,
    );

    expect(html).toContain('FinTrust tự động duyệt');
    expect(html).toContain('Contract (CONTRACT_AUTOMATION)');
    expect(html).toContain('Giải ngân tự động');
    expect(html).toContain('Kết quả giải ngân thành công');
    expect(html).toContain('FT-AUTO-01');
    expect(html).toContain('Lịch sử sự kiện nghiệp vụ');
  });

  it('renders intermediate and failed AUTO states (awaiting terms, unknown reconcile, failed)', () => {
    const awaiting = renderToStaticMarkup(
      <AutoDisbursementProgress
        app={makeAutoApp({ status: 'AWAITING_TERMS_ACCEPTANCE', payout: null })}
      />,
    );
    expect(awaiting).toContain('Chờ người vay chấp thuận');

    const unknown = renderToStaticMarkup(
      <AutoDisbursementProgress
        app={makeAutoApp({
          status: 'PAYOUT_UNKNOWN',
          payout: { status: 'PAYOUT_UNKNOWN' },
        })}
      />,
    );
    expect(unknown).toContain('Đang đối soát');

    const failed = renderToStaticMarkup(
      <AutoDisbursementProgress
        app={makeAutoApp({
          status: 'PAYOUT_FAILED',
          payout: { status: 'PAYOUT_FAILED', failureReason: 'Tài khoản nhận không hợp lệ' },
        })}
      />,
    );
    expect(failed).toContain('Giải ngân thất bại');
    expect(failed).toContain('Tài khoản nhận không hợp lệ');
  });

  it('maps AUTO-01 inbox event metadata accurately', () => {
    expect(getInboxEventMeta('APPLICATION_ANALYZING').title).toBe(
      'FinTrust đang phân tích hồ sơ.',
    );
    expect(getInboxEventMeta('CONTRACT_AUTO_APPROVED').badge).toBe(
      'FinTrust tự động duyệt',
    );
    expect(getInboxEventMeta('LOAN_DISBURSED').badge).toBe('Đã giải ngân');
    expect(getInboxEventMeta('PAYOUT_UNKNOWN').badge).toBe('Đang đối soát');
    expect(getInboxEventMeta('PAYOUT_FAILED').badge).toBe('Thất bại');
  });
});
