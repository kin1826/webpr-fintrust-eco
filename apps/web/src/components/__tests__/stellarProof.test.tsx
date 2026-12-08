import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  StellarProofSection,
  buildStellarExplorerUrl,
} from '../StellarProofSection';
import {
  FIXTURE_P06_APP_IDS,
  resetPhase06FixtureForTest,
  v2Phase06Fixture,
} from '../../services/v2Phase06Fixture';
import { v2AuthFixture } from '../../services/v2AuthFixture';
import type { V2BlockchainProof } from '../../types/v2Phase06';

const SAMPLE_TX_HASH =
  '9138f7b8d3c3cbce2ea2f1b95aece6dde790422c8e97d9127c14cf083051f532';
const SAMPLE_CONTRACT_ID =
  'CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND';

describe('StellarProofSection (BE-05 Stellar blockchain proof)', () => {
  it('renders all 5 BE-05 response shapes accurately', () => {
    // 1. PENDING (with null txHash and with checkpointed txHash -> never shows explorer link)
    const pendingProof: V2BlockchainProof = {
      status: 'PENDING',
      network: 'testnet',
      contractId: SAMPLE_CONTRACT_ID,
      txHash: SAMPLE_TX_HASH,
      confirmedAt: null,
    };
    const pendingHtml = renderToStaticMarkup(
      <StellarProofSection proof={pendingProof} />,
    );
    expect(pendingHtml).toContain('Bằng chứng Stellar');
    expect(pendingHtml).toContain('Đang xác thực trên Stellar');
    expect(pendingHtml).not.toContain('Xem giao dịch');
    expect(buildStellarExplorerUrl(pendingProof)).toBeNull();

    // 2. CONFIRMED (testnet + valid txHash + confirmedAt -> shows timestamp & explorer link)
    const confirmedProof: V2BlockchainProof = {
      status: 'CONFIRMED',
      network: 'testnet',
      contractId: SAMPLE_CONTRACT_ID,
      txHash: SAMPLE_TX_HASH,
      confirmedAt: '2026-12-08T12:49:48.601Z',
    };
    const confirmedHtml = renderToStaticMarkup(
      <StellarProofSection proof={confirmedProof} />,
    );
    expect(confirmedHtml).toContain('Đã xác thực trên Stellar');
    expect(confirmedHtml).toContain('Thời điểm xác thực');
    expect(confirmedHtml).toContain('Xem giao dịch');
    expect(confirmedHtml).toContain(
      `https://stellar.expert/explorer/testnet/tx/${SAMPLE_TX_HASH}`,
    );

    // 3. FAILED (even with checkpointed txHash -> no explorer link & does not imply app declined)
    const failedProof: V2BlockchainProof = {
      status: 'FAILED',
      network: 'testnet',
      contractId: SAMPLE_CONTRACT_ID,
      txHash: SAMPLE_TX_HASH,
      confirmedAt: null,
    };
    const failedHtml = renderToStaticMarkup(
      <StellarProofSection proof={failedProof} />,
    );
    expect(failedHtml).toContain('Chưa thể xác thực trên Stellar');
    expect(failedHtml).toContain('không đồng nghĩa hồ sơ vay bị từ chối');
    expect(failedHtml).not.toContain('Xem giao dịch');
    expect(buildStellarExplorerUrl(failedProof)).toBeNull();

    // 4. Legacy application (blockchainProof: null) -> hidden
    const legacyHtml = renderToStaticMarkup(<StellarProofSection proof={null} />);
    expect(legacyHtml).toBe('');

    // 5. Integration disabled (blockchainProof omitted / undefined) -> hidden
    const disabledHtml = renderToStaticMarkup(
      <StellarProofSection proof={undefined} />,
    );
    expect(disabledHtml).toBe('');
  });

  it('handles CONFIRMED without valid txHash or non-testnet network without rendering a broken link', () => {
    const confirmedNoHash: V2BlockchainProof = {
      status: 'CONFIRMED',
      network: 'testnet',
      contractId: SAMPLE_CONTRACT_ID,
      txHash: null,
      confirmedAt: '2026-12-08T12:49:48.601Z',
    };
    const noHashHtml = renderToStaticMarkup(
      <StellarProofSection proof={confirmedNoHash} />,
    );
    expect(noHashHtml).toContain('Đã xác thực trên Stellar');
    expect(noHashHtml).not.toContain('Xem giao dịch');
    expect(buildStellarExplorerUrl(confirmedNoHash)).toBeNull();

    expect(
      buildStellarExplorerUrl({
        ...confirmedNoHash,
        txHash: 'not-a-valid-hex-hash',
      }),
    ).toBeNull();

    expect(
      buildStellarExplorerUrl({
        status: 'CONFIRMED',
        network: 'mainnet',
        txHash: SAMPLE_TX_HASH,
      }),
    ).toBeNull();
  });

  it('returns the proof for the borrower’s own detail and hides other fixture applications', async () => {
    resetPhase06FixtureForTest();
    const loginRes = await v2AuthFixture.login({
      email: 'user-borrower-1+demo@gmail.com',
      password: 'DemoPassword!1234',
    });
    expect(loginRes.ok).toBe(true);

    const applicationId = FIXTURE_P06_APP_IDS.hdWaitingAssigned;
    const list = await v2Phase06Fixture.listBorrowerApplications();
    expect(list.ok && list.data.map((application) => application.id)).toEqual([applicationId]);

    const detail = await v2Phase06Fixture.getBorrowerApplication(applicationId);
    expect(detail.ok && detail.data.application.blockchainProof?.status).toBe('CONFIRMED');
    expect(detail.ok && detail.data.application.status).toBe('WAITING_FINTRUST_ADMIN');

    const other = await v2Phase06Fixture.getBorrowerApplication(FIXTURE_P06_APP_IDS.hdWaitingUnassigned);
    expect(!other.ok && other.error.code).toBe('NOT_FOUND');
  });
});
