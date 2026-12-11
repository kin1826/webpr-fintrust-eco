import type { V2Result } from '../types/v2Auth';
import type {
  V2AdminDecisionAction,
  V2Application,
  V2InboxItem,
  V2LenderAnalysisNotice,
  V2LoanApplicationPdfPayload,
  V2Report,
  V2ReportPdfPayload,
  V2ReportSource,
  V2ReportViewConfirmation,
  V2ReviewScope,
} from '../types/v2Phase06';
import {
  buildSimulatedLoanApplicationPdfBytes,
  buildSimulatedReportPdfBytes,
} from '../utils/v2PdfGenerator';
import { v2AuthFixture } from './v2AuthFixture';
import { v2Phase04Fixture } from './v2Phase04Fixture';

const FIXTURE_P06_STORAGE_KEY = 'fintrust.v2.fixture.phase06.v2';

interface StoredPdfVersionRecord {
  pdfVersionId: string;
  pdfVersion: number;
  summary: string;
  generatedAt: string;
}

interface StoredReportRecord {
  id: string;
  applicationId: string;
  version: string;
  modelVersion: string;
  score: number | null;
  components: {
    D?: number | null;
    A?: number | null;
    R?: number | null;
    I?: number | null;
    cashFlow?: number | null;
    repaymentCapacity?: number | null;
    savings?: number | null;
    reserve?: number | null;
    incomeStability?: number | null;
  } | null;
  source?: V2ReportSource;
  narrativeModel?: string | null;
  versions: StoredPdfVersionRecord[];
}

interface StoredAckRecord {
  key: string; // `${userId}:${scope}:${orgId ?? 'platform'}:${applicationId}:${pdfVersionId}`
  applicationId: string;
  reportVersionId: string;
  viewedAt: string;
}

interface StoredInboxRecord extends V2InboxItem {
  targetScope: 'admin' | 'lender';
  organizationId: string | null;
  assignedMemberId?: string | null;
}

interface Phase06FixtureState {
  applications: V2Application[];
  reports: StoredReportRecord[];
  acknowledgements: StoredAckRecord[];
  inbox: StoredInboxRecord[];
  idempotency: Record<string, unknown>;
}

const HD_ORG_ID = '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6';
const MA_ORG_ID = '9c0c6aeb-23ce-5189-8530-f87d1ea6485f';
const HD_STAFF_MEMBER_ID = '30207c86-9e6c-53b4-a8e5-134209517589';
const HD_STAFF_USER_ID = 'ea8afba7-d672-58ff-b84a-f29cb96f3c51';

export const FIXTURE_P06_APP_IDS = {
  hdWaitingAssigned: '06000000-0000-4000-8000-000000000101',
  hdWaitingUnassigned: '06000000-0000-4000-8000-000000000102',
  maWaitingOtherTenant: '06000000-0000-4000-8000-000000000103',
} as const;

export const FIXTURE_LENDING_DEMO_IDS = {
  th1AutoDisbursed: 'b0000000-0000-4000-8000-00000000001f',
  th2ContractFailPreHandoff: 'b0000000-0000-4000-8000-000000000020',
  th3FloorNotMetAuto: 'b0000000-0000-4000-8000-000000000021',
  manualStaffHandedOff: 'b0000000-0000-4000-8000-000000000022',
  payoutUnknownCase: 'b0000000-0000-4000-8000-000000000023',
} as const;

function ss(): Storage | null {
  try {
    return typeof globalThis.sessionStorage !== 'undefined'
      ? globalThis.sessionStorage
      : null;
  } catch {
    return null;
  }
}

function makePdfPath(
  scope: V2ReviewScope,
  applicationId: string,
  pdfVersionId: string,
): string {
  const prefix = scope === 'admin' ? 'admin' : 'lender';
  return `/api/v2/${prefix}/applications/${encodeURIComponent(applicationId)}/report/versions/${encodeURIComponent(pdfVersionId)}/pdf`;
}

function defaultState(): Phase06FixtureState {
  return {
    applications: [
      {
        id: FIXTURE_P06_APP_IDS.hdWaitingAssigned,
        organizationId: HD_ORG_ID,
        organizationName: 'Hải Đăng Demo',
        packageId: '338324da-1140-5df7-90bb-cd6813217676',
        packageVersionId: '8ff64106-220d-5552-a3fe-007319c0edda',
        packageName: 'Gói vay Hải Đăng Tiêu Dùng',
        borrowerName: 'Minh Anh Demo',
        amountVnd: 45_000_000,
        termMonths: 12,
        status: 'WAITING_FINTRUST_ADMIN',
        submittedAt: '2026-12-05T18:10:00Z',
        publicReason: null,
        assignedMemberId: HD_STAFF_MEMBER_ID,
        assignedMemberName: 'Hải Đăng Demo Staff',
        fhsFloorAssessment: {
          score: 32,
          minFhs: 70,
          outcome: 'BELOW_FLOOR',
        },
        blockchainProof: {
          status: 'CONFIRMED',
          network: 'testnet',
          contractId:
            'CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND',
          txHash:
            '9138f7b8d3c3cbce2ea2f1b95aece6dde790422c8e97d9127c14cf083051f532',
          confirmedAt: '2026-12-08T12:49:48.601Z',
        },
      },
      {
        id: FIXTURE_P06_APP_IDS.hdWaitingUnassigned,
        organizationId: HD_ORG_ID,
        organizationName: 'Hải Đăng Demo',
        packageId: '338324da-1140-5df7-90bb-cd6813217676',
        packageVersionId: '8ff64106-220d-5552-a3fe-007319c0edda',
        packageName: 'Gói vay Hải Đăng Tiêu Dùng',
        borrowerName: 'Hoàng Nam Demo',
        amountVnd: 80_000_000,
        termMonths: 24,
        status: 'WAITING_FINTRUST_ADMIN',
        submittedAt: '2026-12-05T19:20:00Z',
        publicReason: null,
        assignedMemberId: null,
        assignedMemberName: null,
        fhsFloorAssessment: {
          score: 74,
          minFhs: 70,
          outcome: 'MEETS_FLOOR',
        },
        blockchainProof: {
          status: 'PENDING',
          network: 'testnet',
          contractId:
            'CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND',
          txHash: null,
          confirmedAt: null,
        },
      },
      {
        id: FIXTURE_P06_APP_IDS.maWaitingOtherTenant,
        organizationId: MA_ORG_ID,
        organizationName: 'Mộc Ánh Demo',
        packageId: '0bc3a5d1-f9f9-5abf-add7-0880ed97bc25',
        packageVersionId: '2463f3b9-cdc9-58a3-96cb-af1a3f8ad4cc',
        packageName: 'Gói vay Mộc Ánh Linh Hoạt',
        borrowerName: 'Lan Hương Demo',
        amountVnd: 60_000_000,
        termMonths: 18,
        status: 'WAITING_FINTRUST_ADMIN',
        submittedAt: '2026-12-05T20:05:00Z',
        publicReason: null,
        assignedMemberId: null,
        assignedMemberName: null,
        blockchainProof: {
          status: 'FAILED',
          network: 'testnet',
          contractId:
            'CCFO5UOBDBKFW6M7VUGX3I3YRFBBO5BBHVADTJAUN3LUZHXUWV5LWQND',
          txHash: null,
          confirmedAt: null,
        },
        disbursementMode: 'MANUAL',
        lenderHandedOffAt: '2026-12-05T20:06:00Z',
      },
      {
        id: FIXTURE_LENDING_DEMO_IDS.th1AutoDisbursed,
        organizationId: HD_ORG_ID,
        organizationName: 'Hải Đăng Demo',
        packageId: 'b0000000-0000-4000-8000-000000000001',
        packageVersionId: 'b0000000-0000-4000-8000-00000000000b',
        packageName: 'FinTrust Demo Hải Đăng (AUTO)',
        borrowerName: 'Nguyễn Minh Quân (TH1)',
        amountVnd: 10_000_000,
        termMonths: 12,
        status: 'DISBURSED',
        submittedAt: '2026-12-10T03:00:00Z',
        publicReason: null,
        assignedMemberId: null,
        assignedMemberName: null,
        fhsFloorAssessment: { score: 84, minFhs: 84, outcome: 'MEETS_FLOOR' },
        adjudication: {
          processingStatus: 'COMPLETE',
          outcome: 'CONTRACT_PASS',
          source: 'CONTRACT',
          reasonCodes: [],
          policyId: 'b0000000-0000-4000-8000-000000000015',
          policyVersion: 1,
          borrowerRevision: 1,
          assessedAt: '2026-12-10T03:00:05Z',
        },
        decisions: {
          fintrust: {
            stage: 'FINTRUST',
            decision: 'APPROVE',
            source: 'CONTRACT_AUTOMATION',
            actorId: null,
            reason: null,
            decidedAt: '2026-12-10T03:00:05Z',
          },
          bank: {
            stage: 'BANK',
            decision: 'AGREE',
            source: 'BANK_DELEGATION',
            actorId: null,
            reason: null,
            decidedAt: '2026-12-10T03:00:06Z',
          },
        },
        disbursementMode: 'AUTO',
        lenderHandedOffAt: '2026-12-10T03:00:06Z',
        payout: {
          status: 'DISBURSED',
          disbursedAmountVnd: 10_000_000,
          reference: 'FT-PAY-20261210-TH1',
          accountMask: 'BIDV ****0001',
          confirmedAt: '2026-12-10T03:05:00Z',
        },
        loanId: 'loan-demo-th1-001',
        updatedAt: '2026-12-10T03:05:00Z',
      },
      {
        id: FIXTURE_LENDING_DEMO_IDS.th2ContractFailPreHandoff,
        organizationId: HD_ORG_ID,
        organizationName: 'Hải Đăng Demo',
        packageId: 'b0000000-0000-4000-8000-000000000002',
        packageVersionId: 'b0000000-0000-4000-8000-00000000000c',
        packageName: 'FinTrust Demo Hải Đăng (TH2)',
        borrowerName: 'Trần Gia Huy (TH2)',
        amountVnd: 10_000_000,
        termMonths: 12,
        status: 'WAITING_FINTRUST_ADMIN',
        submittedAt: '2026-12-10T04:10:00Z',
        publicReason: null,
        assignedMemberId: null,
        assignedMemberName: null,
        fhsFloorAssessment: { score: 84, minFhs: 84, outcome: 'MEETS_FLOOR' },
        adjudication: {
          processingStatus: 'COMPLETE',
          outcome: 'CONTRACT_FAIL',
          source: 'CONTRACT',
          reasonCodes: ['CASH_FLOW'],
          policyId: 'b0000000-0000-4000-8000-000000000016',
          policyVersion: 1,
          borrowerRevision: 1,
          assessedAt: '2026-12-10T04:10:05Z',
        },
        decisions: { fintrust: null, bank: null },
        disbursementMode: 'MANUAL',
        lenderHandedOffAt: null,
        payout: null,
        loanId: null,
        updatedAt: '2026-12-10T04:10:05Z',
      },
      {
        id: FIXTURE_LENDING_DEMO_IDS.th3FloorNotMetAuto,
        organizationId: HD_ORG_ID,
        organizationName: 'Hải Đăng Demo',
        packageId: 'b0000000-0000-4000-8000-000000000003',
        packageVersionId: 'b0000000-0000-4000-8000-00000000000d',
        packageName: 'FinTrust Demo Hải Đăng (TH3)',
        borrowerName: 'Lê Thu Trang (TH3)',
        amountVnd: 10_000_000,
        termMonths: 12,
        status: 'WAITING_FINTRUST_ADMIN',
        submittedAt: '2026-12-10T04:20:00Z',
        publicReason: null,
        assignedMemberId: null,
        assignedMemberName: null,
        fhsFloorAssessment: { score: 32, minFhs: 84, outcome: 'BELOW_FLOOR' },
        adjudication: {
          processingStatus: 'COMPLETE',
          outcome: 'FLOOR_NOT_MET',
          source: 'BACKEND_FLOOR',
          reasonCodes: ['FHS_FLOOR'],
          policyId: 'b0000000-0000-4000-8000-000000000017',
          policyVersion: 1,
          borrowerRevision: 1,
          assessedAt: '2026-12-10T04:20:02Z',
        },
        decisions: { fintrust: null, bank: null },
        disbursementMode: 'AUTO',
        lenderHandedOffAt: null,
        payout: null,
        loanId: null,
        updatedAt: '2026-12-10T04:20:02Z',
      },
      {
        id: FIXTURE_LENDING_DEMO_IDS.manualStaffHandedOff,
        organizationId: HD_ORG_ID,
        organizationName: 'Hải Đăng Demo',
        packageId: 'b0000000-0000-4000-8000-000000000002',
        packageVersionId: 'b0000000-0000-4000-8000-00000000000c',
        packageName: 'FinTrust Demo Hải Đăng (Thủ công)',
        borrowerName: 'Phạm Quốc Bảo (Manual)',
        amountVnd: 30_000_000,
        termMonths: 18,
        status: 'PENDING_BANK_CONFIRMATION',
        submittedAt: '2026-12-10T05:00:00Z',
        publicReason: null,
        assignedMemberId: null,
        assignedMemberName: null,
        fhsFloorAssessment: { score: 84, minFhs: 75, outcome: 'MEETS_FLOOR' },
        adjudication: {
          processingStatus: 'COMPLETE',
          outcome: 'CONTRACT_FAIL',
          source: 'CONTRACT',
          reasonCodes: ['REPAYMENT_CAPACITY'],
          policyId: 'b0000000-0000-4000-8000-000000000016',
          policyVersion: 1,
          borrowerRevision: 1,
          assessedAt: '2026-12-10T05:00:08Z',
        },
        decisions: {
          fintrust: {
            stage: 'FINTRUST',
            decision: 'APPROVE',
            source: 'FINTRUST_ADMIN',
            actorId: '55aeadd0-3095-5b80-8744-9ba9c07c9370',
            reason: 'Thu nhập ổn định, đủ điều kiện chuyển tổ chức xem xét thủ công.',
            decidedAt: '2026-12-10T05:15:00Z',
          },
          bank: null,
        },
        disbursementMode: 'MANUAL',
        lenderHandedOffAt: '2026-12-10T05:15:00Z',
        payout: null,
        loanId: null,
        updatedAt: '2026-12-10T05:15:00Z',
      },
      {
        id: FIXTURE_LENDING_DEMO_IDS.payoutUnknownCase,
        organizationId: HD_ORG_ID,
        organizationName: 'Hải Đăng Demo',
        packageId: 'b0000000-0000-4000-8000-000000000001',
        packageVersionId: 'b0000000-0000-4000-8000-00000000000b',
        packageName: 'FinTrust Demo Hải Đăng (AUTO)',
        borrowerName: 'Đỗ Hải Yến (Đối soát)',
        amountVnd: 25_000_000,
        termMonths: 12,
        status: 'PAYOUT_UNKNOWN',
        submittedAt: '2026-12-10T06:00:00Z',
        publicReason: null,
        assignedMemberId: null,
        assignedMemberName: null,
        fhsFloorAssessment: { score: 86, minFhs: 84, outcome: 'MEETS_FLOOR' },
        adjudication: {
          processingStatus: 'COMPLETE',
          outcome: 'CONTRACT_PASS',
          source: 'CONTRACT',
          reasonCodes: [],
          policyId: 'b0000000-0000-4000-8000-000000000015',
          policyVersion: 1,
          borrowerRevision: 1,
          assessedAt: '2026-12-10T06:00:05Z',
        },
        decisions: {
          fintrust: {
            stage: 'FINTRUST',
            decision: 'APPROVE',
            source: 'CONTRACT_AUTOMATION',
            actorId: null,
            reason: null,
            decidedAt: '2026-12-10T06:00:05Z',
          },
          bank: {
            stage: 'BANK',
            decision: 'AGREE',
            source: 'BANK_DELEGATION',
            actorId: null,
            reason: null,
            decidedAt: '2026-12-10T06:00:06Z',
          },
        },
        disbursementMode: 'AUTO',
        lenderHandedOffAt: '2026-12-10T06:00:06Z',
        payout: {
          status: 'PAYOUT_UNKNOWN',
          disbursedAmountVnd: null,
          reference: 'FT-PAY-20261210-UNK',
          accountMask: 'BIDV ****0002',
          confirmedAt: null,
        },
        loanId: null,
        updatedAt: '2026-12-10T06:12:00Z',
      },
    ],
    reports: [
      {
        id: '06000000-0000-4000-8000-000000000201',
        applicationId: FIXTURE_P06_APP_IDS.hdWaitingAssigned,
        version: 'demo-report-v1',
        modelVersion: 'FHS-DEMO-0.1',
        score: 78,
        components: { D: 80, A: 76, R: 74, I: 82 },
        versions: [
          {
            pdfVersionId: '06000000-0000-4000-8000-000000000301',
            pdfVersion: 1,
            summary:
              'Dong tien thu nhap on dinh trong 6 thang gan nhat (mo phong). Ty le no tren thu nhap o muc an toan cho khoan vay 45 trieu VND ky han 12 thang.',
            generatedAt: '2026-12-05T18:12:00Z',
          },
        ],
      },
      {
        id: '06000000-0000-4000-8000-000000000202',
        applicationId: FIXTURE_P06_APP_IDS.hdWaitingUnassigned,
        version: 'demo-report-v1',
        modelVersion: 'FHS-DEMO-0.1',
        score: 64,
        components: { D: 62, A: 68, R: 60, I: 66 },
        versions: [
          {
            pdfVersionId: '06000000-0000-4000-8000-000000000302',
            pdfVersion: 1,
            summary:
              'Ho so co bien dong dong tien nhe o 2 ky gan nhat (mo phong). Khuyen nghi Admin kiem tra ky han 24 thang va ghi ro ly do phe duyet hoac tu choi.',
            generatedAt: '2026-12-05T19:22:00Z',
          },
        ],
      },
      {
        id: '06000000-0000-4000-8000-000000000203',
        applicationId: FIXTURE_P06_APP_IDS.maWaitingOtherTenant,
        version: 'demo-report-v1',
        modelVersion: 'FHS-DEMO-0.1',
        score: 83,
        components: { D: 85, A: 80, R: 82, I: 85 },
        versions: [
          {
            pdfVersionId: '06000000-0000-4000-8000-000000000303',
            pdfVersion: 1,
            summary:
              'Ho so thuoc to chuc Moc Anh Demo. Lich su thanh toan va muc tiet kiem mo phong dat nguong tot cho ky han 18 thang.',
            generatedAt: '2026-12-05T20:06:00Z',
          },
        ],
      },
      {
        id: 'b0000000-0000-4000-8000-000000000033',
        applicationId: FIXTURE_LENDING_DEMO_IDS.th1AutoDisbursed,
        version: 'lending-demo-report-v1',
        modelVersion: 'FHS-DEMO-5-V1',
        score: 84,
        components: {
          cashFlow: 88,
          repaymentCapacity: 73,
          savings: null,
          reserve: null,
          incomeStability: null,
        },
        source: 'TEMPLATE_FALLBACK',
        versions: [
          {
            pdfVersionId: 'b0000000-0000-4000-8000-00000000003d',
            pdfVersion: 1,
            summary: 'Kết quả TH1 dựa trên dữ liệu tài chính mô phỏng. Smart Contract đã tự động phê duyệt.',
            generatedAt: '2026-12-10T03:00:05Z',
          },
        ],
      },
      {
        id: 'b0000000-0000-4000-8000-000000000034',
        applicationId: FIXTURE_LENDING_DEMO_IDS.th2ContractFailPreHandoff,
        version: 'lending-demo-report-v1',
        modelVersion: 'FHS-DEMO-5-V1',
        score: 84,
        components: {
          cashFlow: 88,
          repaymentCapacity: 73,
          savings: null,
          reserve: null,
          incomeStability: null,
        },
        source: 'GEMINI',
        narrativeModel: 'gemini-2.5-flash',
        versions: [
          {
            pdfVersionId: 'b0000000-0000-4000-8000-00000000003e',
            pdfVersion: 1,
            summary: 'Hồ sơ TH2 đạt điểm sàn 84/84 nhưng dòng tiền 88 thấp hơn ngưỡng gói 89 (CASH_FLOW). Cần FinTrust Admin xem xét ngoại lệ.',
            generatedAt: '2026-12-10T04:10:06Z',
          },
        ],
      },
      {
        id: 'b0000000-0000-4000-8000-000000000035',
        applicationId: FIXTURE_LENDING_DEMO_IDS.th3FloorNotMetAuto,
        version: 'lending-demo-report-v1',
        modelVersion: 'FHS-DEMO-5-V1',
        score: 32,
        components: {
          cashFlow: 10,
          repaymentCapacity: 84,
          savings: null,
          reserve: null,
          incomeStability: null,
        },
        source: 'TEMPLATE_FALLBACK',
        versions: [
          {
            pdfVersionId: 'b0000000-0000-4000-8000-00000000003f',
            pdfVersion: 1,
            summary: 'Hồ sơ TH3 có FHS 32/100 dưới điểm sàn 84/100 (FHS_FLOOR). Chuyển trực tiếp FinTrust Admin xét duyệt thủ công (0 lần gọi Contract).',
            generatedAt: '2026-12-10T04:20:03Z',
          },
        ],
      },
      {
        id: 'b0000000-0000-4000-8000-000000000036',
        applicationId: FIXTURE_LENDING_DEMO_IDS.manualStaffHandedOff,
        version: 'lending-demo-report-v1',
        modelVersion: 'FHS-DEMO-5-V1',
        score: 84,
        components: {
          cashFlow: 88,
          repaymentCapacity: 73,
          savings: null,
          reserve: null,
          incomeStability: null,
        },
        source: 'GEMINI',
        narrativeModel: 'gemini-2.5-flash',
        versions: [
          {
            pdfVersionId: 'b0000000-0000-4000-8000-000000000040',
            pdfVersion: 1,
            summary: 'Báo cáo đã bàn giao cho Hải Đăng Demo. Owner/Manager xem bản đầy đủ Gemini AI; Staff được giao xem bản rút gọn.',
            generatedAt: '2026-12-10T05:15:02Z',
          },
        ],
      },
    ],
    acknowledgements: [],
    inbox: [
      {
        id: '06000000-0000-4000-8000-000000000401',
        applicationId: FIXTURE_P06_APP_IDS.hdWaitingAssigned,
        event: 'REPORT_READY',
        reportId: '06000000-0000-4000-8000-000000000201',
        createdAt: '2026-12-05T18:12:30Z',
        readAt: null,
        title: 'Hồ sơ mới chờ Admin FinTrust thẩm định',
        summary: 'Báo cáo PDF v1 đã sẵn sàng để xem và xác nhận.',
        targetScope: 'admin',
        organizationId: null,
      },
      {
        id: 'b0000000-0000-4000-8000-000000000410',
        applicationId: FIXTURE_LENDING_DEMO_IDS.th2ContractFailPreHandoff,
        event: 'APPLICATION_ANALYZING',
        reportId: null,
        createdAt: '2026-12-10T04:10:05Z',
        readAt: null,
        title: 'FinTrust đang phân tích hồ sơ.',
        summary: 'Hồ sơ mới đang trong quá trình thẩm định tại FinTrust. Báo cáo PDF sẽ xuất hiện sau khi bàn giao.',
        targetScope: 'lender',
        organizationId: HD_ORG_ID,
      },
      {
        id: 'b0000000-0000-4000-8000-000000000411',
        applicationId: FIXTURE_LENDING_DEMO_IDS.manualStaffHandedOff,
        event: 'REPORT_READY',
        reportId: 'b0000000-0000-4000-8000-000000000036',
        createdAt: '2026-12-10T05:15:05Z',
        readAt: null,
        title: 'Báo cáo thẩm định đã bàn giao cho tổ chức',
        summary: 'Hồ sơ thủ công đã sẵn sàng để xem PDF và xác nhận giải ngân.',
        targetScope: 'lender',
        organizationId: HD_ORG_ID,
        assignedMemberId: HD_STAFF_MEMBER_ID,
      },
      {
        id: '06000000-0000-4000-8000-000000000402',
        applicationId: FIXTURE_P06_APP_IDS.hdWaitingUnassigned,
        event: 'REPORT_READY',
        reportId: '06000000-0000-4000-8000-000000000202',
        createdAt: '2026-12-05T19:22:30Z',
        readAt: null,
        title: 'Hồ sơ mới chờ Admin FinTrust thẩm định',
        summary: 'Báo cáo PDF v1 đã sẵn sàng để xem và xác nhận.',
        targetScope: 'admin',
        organizationId: null,
      },
      {
        id: 'b0000000-0000-4000-8000-000000000410',
        applicationId: FIXTURE_LENDING_DEMO_IDS.th2ContractFailPreHandoff,
        event: 'APPLICATION_ANALYZING',
        reportId: null,
        createdAt: '2026-12-10T04:10:05Z',
        readAt: null,
        title: 'FinTrust đang phân tích hồ sơ.',
        summary: 'Hồ sơ mới đang trong quá trình thẩm định tại FinTrust. Báo cáo PDF sẽ xuất hiện sau khi bàn giao.',
        targetScope: 'lender',
        organizationId: HD_ORG_ID,
      },
      {
        id: 'b0000000-0000-4000-8000-000000000411',
        applicationId: FIXTURE_LENDING_DEMO_IDS.manualStaffHandedOff,
        event: 'REPORT_READY',
        reportId: 'b0000000-0000-4000-8000-000000000036',
        createdAt: '2026-12-10T05:15:05Z',
        readAt: null,
        title: 'Báo cáo thẩm định đã bàn giao cho tổ chức',
        summary: 'Hồ sơ thủ công đã sẵn sàng để xem PDF và xác nhận giải ngân.',
        targetScope: 'lender',
        organizationId: HD_ORG_ID,
        assignedMemberId: HD_STAFF_MEMBER_ID,
      },
      {
        id: '06000000-0000-4000-8000-000000000403',
        applicationId: FIXTURE_P06_APP_IDS.hdWaitingAssigned,
        event: 'REPORT_READY',
        reportId: '06000000-0000-4000-8000-000000000201',
        createdAt: '2026-12-05T18:13:00Z',
        readAt: null,
        title: 'Báo cáo PDF v1 sẵn sàng cho Hải Đăng Demo',
        summary: 'Đã phân công cho Hải Đăng Demo Staff.',
        targetScope: 'lender',
        organizationId: HD_ORG_ID,
        assignedMemberId: HD_STAFF_MEMBER_ID,
      },
      {
        id: '06000000-0000-4000-8000-000000000404',
        applicationId: FIXTURE_P06_APP_IDS.hdWaitingUnassigned,
        event: 'REPORT_READY',
        reportId: '06000000-0000-4000-8000-000000000202',
        createdAt: '2026-12-05T19:23:00Z',
        readAt: null,
        title: 'Hồ sơ mới trong Hải Đăng Demo (chưa phân công)',
        summary: 'Owner/Manager có thể phân công Staff và xem báo cáo PDF.',
        targetScope: 'lender',
        organizationId: HD_ORG_ID,
        assignedMemberId: null,
      },
      {
        id: '06000000-0000-4000-8000-000000000405',
        applicationId: FIXTURE_P06_APP_IDS.maWaitingOtherTenant,
        event: 'REPORT_READY',
        reportId: '06000000-0000-4000-8000-000000000203',
        createdAt: '2026-12-05T20:07:00Z',
        readAt: null,
        title: 'Báo cáo PDF v1 sẵn sàng cho Mộc Ánh Demo',
        summary: 'Báo cáo trong phạm vi tổ chức Mộc Ánh Demo.',
        targetScope: 'lender',
        organizationId: MA_ORG_ID,
        assignedMemberId: null,
      },
    ],
    idempotency: {},
  };
}

function loadState(): Phase06FixtureState {
  const storage = ss();
  if (!storage) return defaultState();
  try {
    const raw = storage.getItem(FIXTURE_P06_STORAGE_KEY);
    if (!raw) {
      const seed = defaultState();
      storage.setItem(FIXTURE_P06_STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    return JSON.parse(raw) as Phase06FixtureState;
  } catch {
    return defaultState();
  }
}

function saveState(state: Phase06FixtureState): void {
  const storage = ss();
  if (!storage) return;
  storage.setItem(FIXTURE_P06_STORAGE_KEY, JSON.stringify(state));
}

async function requireActiveSession() {
  const res = await v2AuthFixture.getSession();
  if (!res.ok || !res.data) {
    return {
      ok: false as const,
      error: {
        code: 'UNAUTHENTICATED' as const,
        message: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.',
      },
    };
  }
  return { ok: true as const, data: res.data };
}

function makeAckKey(
  userId: string,
  scope: V2ReviewScope,
  organizationId: string | null,
  applicationId: string,
  pdfVersionId: string,
): string {
  return `${userId}:${scope}:${organizationId ?? 'platform'}:${applicationId}:${pdfVersionId}`;
}

function canLenderAccessApp(
  session: { userId: string; role: string; organizationId: string | null },
  app: V2Application,
): boolean {
  if (!session.organizationId || app.organizationId !== session.organizationId) {
    return false;
  }
  if (session.role === 'LENDER_OWNER' || session.role === 'LENDER_MANAGER') {
    return true;
  }
  if (session.role === 'LENDER_STAFF') {
    if (session.userId === HD_STAFF_USER_ID) {
      return app.assignedMemberId === HD_STAFF_MEMBER_ID;
    }
    return app.assignedMemberId === session.userId;
  }
  return false;
}

function currentVersionOf(report: StoredReportRecord): StoredPdfVersionRecord {
  return report.versions[report.versions.length - 1];
}

let simulatedPdfErrorRemaining = 0;
export function setSimulatedPdfErrorCountForTest(count: number): void {
  simulatedPdfErrorRemaining = count;
}

export const v2Phase06Fixture = {
  async listAdminReviewQueue(): Promise<V2Result<V2Application[]>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (auth.data.role !== 'PLATFORM_ADMIN') {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Quản trị FinTrust được xem hàng đợi xét duyệt.',
        },
      };
    }
    const state = loadState();
    return {
      ok: true,
      data: state.applications
        .filter((a) => a.status === 'WAITING_FINTRUST_ADMIN')
        .map((a) => ({ ...a })),
    };
  },

  async getAdminApplication(
    applicationId: string,
  ): Promise<V2Result<V2Application>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (auth.data.role !== 'PLATFORM_ADMIN') {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Quản trị FinTrust được xem chi tiết hồ sơ.',
        },
      };
    }
    const state = loadState();
    const app = state.applications.find((a) => a.id === applicationId);
    if (!app) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ vay.' },
      };
    }
    // Remains accessible even after leaving WAITING_FINTRUST_ADMIN queue (e.g. from inbox)
    const hideFhsFloor = (auth.data.role as string) === 'LENDER_STAFF';
    return {
      ok: true,
      data: {
        ...app,
        fhsFloorAssessment: hideFhsFloor ? null : (app.fhsFloorAssessment ?? null),
      },
    };
  },

  async listAllAdminApplications(): Promise<V2Result<V2Application[]>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (auth.data.role !== 'PLATFORM_ADMIN') {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Quản trị FinTrust được xem toàn bộ hồ sơ nền tảng.',
        },
      };
    }
    const state = loadState();
    return { ok: true, data: state.applications.map((a) => ({ ...a })) };
  },

  async listLenderApplications(): Promise<V2Result<V2Application[]>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (
      auth.data.role !== 'LENDER_OWNER' &&
      auth.data.role !== 'LENDER_MANAGER' &&
      auth.data.role !== 'LENDER_STAFF'
    ) {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Tài khoản không thuộc cổng Tổ chức cho vay.',
        },
      };
    }
    const state = loadState();
    const visible = state.applications.filter((a) =>
      canLenderAccessApp(auth.data, a),
    );
    const hideFhsFloor = (auth.data.role as string) === 'LENDER_STAFF';
    return {
      ok: true,
      data: visible.map((a) => ({
        ...a,
        fhsFloorAssessment: hideFhsFloor ? null : (a.fhsFloorAssessment ?? null),
      })),
    };
  },

  async getLenderApplication(
    applicationId: string,
  ): Promise<V2Result<V2Application | V2LenderAnalysisNotice>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (
      auth.data.role !== 'LENDER_OWNER' &&
      auth.data.role !== 'LENDER_MANAGER' &&
      auth.data.role !== 'LENDER_STAFF'
    ) {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Tài khoản không thuộc cổng Tổ chức cho vay.',
        },
      };
    }
    const state = loadState();
    const app = state.applications.find((a) => a.id === applicationId);
    if (!app || !canLenderAccessApp(auth.data, app)) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message:
            'Không tìm thấy hồ sơ trong phạm vi tổ chức hoặc phân công của bạn.',
        },
      };
    }
    if (app.lenderHandedOffAt === null) {
      if (auth.data.role === 'LENDER_STAFF') {
        return {
          ok: false,
          error: {
            code: 'NOT_FOUND',
            message: 'Không tìm thấy hồ sơ trong phạm vi phân công.',
          },
        };
      }
      return {
        ok: true,
        data: {
          id: app.id,
          status: 'ANALYZING',
          message: 'FinTrust đang phân tích hồ sơ.',
        },
      };
    }
    const hideFhsFloor = (auth.data.role as string) === 'LENDER_STAFF';
    return {
      ok: true,
      data: {
        ...app,
        fhsFloorAssessment: hideFhsFloor ? null : (app.fhsFloorAssessment ?? null),
      },
    };
  },

  async assignLenderApplication(
    applicationId: string,
    memberId: string | null,
  ): Promise<V2Result<V2Application>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (
      (auth.data.role !== 'LENDER_OWNER' &&
        auth.data.role !== 'LENDER_MANAGER') ||
      !auth.data.organizationId
    ) {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Chủ tổ chức hoặc Quản lý được phân công nhân viên.',
        },
      };
    }
    const state = loadState();
    const app = state.applications.find(
      (a) =>
        a.id === applicationId && a.organizationId === auth.data.organizationId,
    );
    if (!app) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Không tìm thấy hồ sơ thuộc tổ chức hiện tại.',
        },
      };
    }

    if (memberId === null) {
      app.assignedMemberId = null;
      app.assignedMemberName = null;
    } else {
      const membersRes = await v2Phase04Fixture.listMembers();
      if (!membersRes.ok) return membersRes;
      const target = membersRes.data.find(
        (m) =>
          m.id === memberId &&
          m.organizationId === auth.data.organizationId &&
          m.role === 'LENDER_STAFF' &&
          m.status === 'ACTIVE',
      );
      if (!target) {
        return {
          ok: false,
          error: {
            code: 'VALIDATION',
            message:
              'Chỉ có thể phân công cho Nhân viên (LENDER_STAFF) đang hoạt động trong cùng tổ chức.',
          },
        };
      }
      app.assignedMemberId = target.id;
      app.assignedMemberName = target.displayName ?? target.userId;
    }

    for (const item of state.inbox) {
      if (
        item.targetScope === 'lender' &&
        item.applicationId === app.id &&
        item.organizationId === auth.data.organizationId
      ) {
        item.assignedMemberId = app.assignedMemberId ?? null;
      }
    }

    saveState(state);
    const hideFhsFloor = (auth.data.role as string) === 'LENDER_STAFF';
    return {
      ok: true,
      data: {
        ...app,
        fhsFloorAssessment: hideFhsFloor ? null : (app.fhsFloorAssessment ?? null),
      },
    };
  },

  async getApplicationReport(
    scope: V2ReviewScope,
    applicationId: string,
  ): Promise<V2Result<V2Report>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    const state = loadState();
    const app = state.applications.find((a) => a.id === applicationId);
    if (!app) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ.' },
      };
    }
    if (scope === 'admin') {
      if (auth.data.role !== 'PLATFORM_ADMIN') {
        return {
          ok: false,
          error: {
            code: 'FORBIDDEN',
            message: 'Chỉ Quản trị FinTrust được đọc báo cáo ở phạm vi Admin.',
          },
        };
      }
    } else if (!canLenderAccessApp(auth.data, app)) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Không tìm thấy báo cáo trong phạm vi tổ chức hoặc phân công.',
        },
      };
    } else if (app.lenderHandedOffAt === null) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Không tìm thấy tài nguyên.',
        },
      };
    }

    const report = state.reports.find((r) => r.applicationId === applicationId);
    if (!report) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Hồ sơ chưa có báo cáo thẩm định.',
        },
      };
    }

    const currentVer = currentVersionOf(report);
    const ackKey = makeAckKey(
      auth.data.userId,
      scope,
      auth.data.organizationId,
      applicationId,
      currentVer.pdfVersionId,
    );
    const ack = state.acknowledgements.find((a) => a.key === ackKey);
    const isStaff = scope === 'lender' && auth.data.role === 'LENDER_STAFF';

    return {
      ok: true,
      data: {
        id: report.id,
        applicationId: report.applicationId,
        version: report.version,
        modelVersion: report.modelVersion,
        score: isStaff ? null : report.score,
        components: isStaff ? null : report.components,
        summary: isStaff
          ? 'Báo cáo rút gọn dành cho nhân viên phụ trách (ẩn điểm số và diễn giải chi tiết).'
          : currentVer.summary,
        generatedAt: currentVer.generatedAt,
        pdfVersionId: currentVer.pdfVersionId,
        pdfVersion: currentVer.pdfVersion,
        pdfPath: makePdfPath(scope, applicationId, currentVer.pdfVersionId),
        viewedAt: ack?.viewedAt ?? null,
        audience:
          scope === 'admin'
            ? 'ADMIN'
            : isStaff
              ? 'LENDER_STAFF'
              : 'LENDER',
        source: isStaff ? 'TEMPLATE_FALLBACK' : (report.source ?? 'TEMPLATE_FALLBACK'),
        templateVersion: report.version,
        narrativeModel: isStaff ? null : (report.narrativeModel ?? null),
      },
    };
  },

  async fetchLoanApplicationPdf(
    scope: V2ReviewScope,
    applicationId: string,
  ): Promise<V2Result<V2LoanApplicationPdfPayload>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;

    const app = loadState().applications.find((a) => a.id === applicationId);
    const canAccess =
      app &&
      (scope === 'admin'
        ? auth.data.role === 'PLATFORM_ADMIN'
        : canLenderAccessApp(auth.data, app) && Boolean(app.lenderHandedOffAt));
    if (!app || !canAccess) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message:
            'Không tìm thấy hồ sơ đề nghị vay trong phạm vi được cấp quyền.',
        },
      };
    }

    const bytes = buildSimulatedLoanApplicationPdfBytes({
      applicationId: app.id,
      packageName: app.packageName ?? app.packageId,
      packageVersionId: app.packageVersionId,
      amountVnd: app.amountVnd,
      termMonths: app.termMonths,
    });
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return {
      ok: true,
      data: {
        blob: new Blob([copy.buffer], { type: 'application/pdf' }),
        filename: `fintrust-loan-application-${applicationId}.pdf`,
        contentType: 'application/pdf',
      },
    };
  },

  async fetchReportPdfByPath(
    pdfPath: string,
    { download = false }: { download?: boolean } = {},
  ): Promise<V2Result<V2ReportPdfPayload>> {
    const match =
      /^\/api\/v2\/(admin|lender)\/applications\/([^/]+)\/report\/versions\/([^/]+)\/pdf/.exec(
        pdfPath,
      );
    if (!match) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Đường dẫn PDF không hợp lệ.' },
      };
    }
    const scope = match[1] as V2ReviewScope;
    const applicationId = decodeURIComponent(match[2]);
    const pdfVersionId = decodeURIComponent(match[3]);

    // Check auth & access scope
    const reportRes = await this.getApplicationReport(scope, applicationId);
    if (!reportRes.ok) return reportRes;

    if (simulatedPdfErrorRemaining > 0) {
      simulatedPdfErrorRemaining -= 1;
      return {
        ok: false,
        error: {
          code: 'TEMPORARILY_UNAVAILABLE',
          message:
            'Không thể tải tệp PDF báo cáo từ máy chủ. Vui lòng bấm Thử lại.',
        },
      };
    }

    const state = loadState();
    const app = state.applications.find((a) => a.id === applicationId)!;
    const report = state.reports.find((r) => r.applicationId === applicationId)!;
    const targetVer = report.versions.find(
      (v) => v.pdfVersionId === pdfVersionId,
    );
    if (!targetVer) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Không tìm thấy phiên bản PDF yêu cầu.',
        },
      };
    }

    const bytes = buildSimulatedReportPdfBytes({
      applicationId: app.id,
      reportId: report.id,
      reportVersion: `v${targetVer.pdfVersion} (${targetVer.pdfVersionId})`,
      modelVersion: report.modelVersion,
      generatedAt: targetVer.generatedAt,
      organizationName: app.organizationName ?? app.organizationId,
      packageName: app.packageName ?? app.packageId,
      packageVersionId: app.packageVersionId,
      borrowerName: app.borrowerName ?? 'Nguoi vay mo phong',
      amountVnd: app.amountVnd,
      termMonths: app.termMonths,
      score: reportRes.data.score,
      components: reportRes.data.components
        ? {
            D:
              reportRes.data.components.D ??
              reportRes.data.components.cashFlow ??
              null,
            A:
              reportRes.data.components.A ??
              reportRes.data.components.repaymentCapacity ??
              null,
            R:
              reportRes.data.components.R ??
              reportRes.data.components.savings ??
              null,
            I:
              reportRes.data.components.I ??
              reportRes.data.components.incomeStability ??
              null,
          }
        : null,
      summary: targetVer.summary,
    });

    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], { type: 'application/pdf' });
    return {
      ok: true,
      data: {
        blob,
        filename: `fintrust-report-${applicationId}-v${targetVer.pdfVersion}${download ? '' : ''}.pdf`,
        pdfVersionId: targetVer.pdfVersionId,
        pdfVersion: targetVer.pdfVersion,
        contentType: 'application/pdf',
      },
    };
  },

  async markReportVersionViewed(
    scope: V2ReviewScope,
    applicationId: string,
    versionId: string,
  ): Promise<V2Result<V2ReportViewConfirmation>> {
    const reportRes = await this.getApplicationReport(scope, applicationId);
    if (!reportRes.ok) return reportRes;
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;

    if (reportRes.data.pdfVersionId !== versionId) {
      return {
        ok: false,
        error: {
          code: 'REPORT_VERSION_STALE',
          message:
            'Phiên bản báo cáo đã thay đổi. Vui lòng tải lại báo cáo và xem phiên bản mới nhất.',
        },
      };
    }

    const state = loadState();
    const ackKey = makeAckKey(
      auth.data.userId,
      scope,
      auth.data.organizationId,
      applicationId,
      versionId,
    );
    let existing = state.acknowledgements.find((a) => a.key === ackKey);
    if (!existing) {
      existing = {
        key: ackKey,
        applicationId,
        reportVersionId: versionId,
        viewedAt: new Date().toISOString(),
      };
      state.acknowledgements.push(existing);
      saveState(state);
    }

    return {
      ok: true,
      data: {
        applicationId: existing.applicationId,
        reportVersionId: existing.reportVersionId,
        viewedAt: existing.viewedAt,
      },
    };
  },

  async issueNewReportVersion(
    applicationId: string,
    idempotencyKey: string,
    nextSummary?: string,
  ): Promise<V2Result<V2Report>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (auth.data.role !== 'PLATFORM_ADMIN') {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Quản trị FinTrust được phát hành phiên bản PDF mới.',
        },
      };
    }
    const state = loadState();
    const idemKey = `issue-ver:${applicationId}:${idempotencyKey}`;
    if (state.idempotency[idemKey]) {
      return this.getApplicationReport('admin', applicationId);
    }
    const report = state.reports.find((r) => r.applicationId === applicationId);
    if (!report) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Không tìm thấy báo cáo.' },
      };
    }
    const prev = currentVersionOf(report);
    const nextNum = prev.pdfVersion + 1;
    const nextId = `06000000-0000-4000-8000-${String(300 + nextNum * 100 + Math.floor(Math.random() * 90)).padStart(12, '0')}`;
    report.versions.push({
      pdfVersionId: nextId,
      pdfVersion: nextNum,
      summary:
        nextSummary ??
        `Cap nhat bao cao mo phong phien ban v${nextNum}. Can xac nhan da xem lai truoc khi quyet dinh.`,
      generatedAt: new Date().toISOString(),
    });
    state.idempotency[idemKey] = nextId;
    saveState(state);
    return this.getApplicationReport('admin', applicationId);
  },

  async submitAdminDecision(
    applicationId: string,
    input: {
      decision: V2AdminDecisionAction;
      reason: string;
      reportVersionId: string;
    },
    idempotencyKey: string,
  ): Promise<V2Result<V2Application>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (auth.data.role !== 'PLATFORM_ADMIN') {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Quản trị FinTrust được ra quyết định thẩm định.',
        },
      };
    }
    const reason = input.reason.trim();
    if (reason.length < 1) {
      return {
        ok: false,
        error: {
          code: 'VALIDATION',
          message: 'Vui lòng nhập lý do quyết định.',
          fieldErrors: { reason: 'Lý do quyết định là bắt buộc.' },
        },
      };
    }

    const state = loadState();
    const idemKey = `admin-dec:${applicationId}:${idempotencyKey}`;
    if (state.idempotency[idemKey]) {
      return { ok: true, data: state.idempotency[idemKey] as V2Application };
    }

    const app = state.applications.find((a) => a.id === applicationId);
    if (!app) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ.' },
      };
    }
    if (app.status !== 'WAITING_FINTRUST_ADMIN') {
      return {
        ok: false,
        error: {
          code: 'INVALID_STATE',
          message: `Hồ sơ đang ở trạng thái ${app.status}, không thể ra quyết định Admin lại.`,
        },
      };
    }

    const report = state.reports.find((r) => r.applicationId === applicationId);
    if (!report) {
      return {
        ok: false,
        error: {
          code: 'REPORT_VIEW_REQUIRED',
          message: 'Hồ sơ chưa có báo cáo thẩm định để xem xét.',
        },
      };
    }

    const currentVer = currentVersionOf(report);
    if (input.reportVersionId !== currentVer.pdfVersionId) {
      return {
        ok: false,
        error: {
          code: 'REPORT_VERSION_STALE',
          message:
            'Báo cáo đã có phiên bản mới. Vui lòng tải lại báo cáo và xác nhận đã xem bản hiện hành.',
        },
      };
    }

    const ackKey = makeAckKey(
      auth.data.userId,
      'admin',
      auth.data.organizationId,
      applicationId,
      currentVer.pdfVersionId,
    );
    const hasAck = state.acknowledgements.some((a) => a.key === ackKey);
    if (!hasAck) {
      return {
        ok: false,
        error: {
          code: 'REPORT_VIEW_REQUIRED',
          message:
            'Tài khoản Quản trị hiện tại chưa xác nhận đã xem báo cáo PDF phiên bản hiện hành.',
        },
      };
    }

    const nowIso = new Date().toISOString();
    const isAutoDelegated =
      input.decision === 'APPROVE' && app.disbursementMode === 'AUTO';
    app.status =
      input.decision === 'APPROVE'
        ? isAutoDelegated
          ? 'AWAITING_TERMS_ACCEPTANCE'
          : 'PENDING_BANK_CONFIRMATION'
        : 'FINTRUST_DECLINED';
    app.publicReason =
      input.decision === 'DECLINE' ? reason : null;
    app.lenderHandedOffAt = nowIso;
    app.updatedAt = nowIso;
    app.decisions = {
      fintrust: {
        stage: 'FINTRUST',
        decision: input.decision,
        source: 'FINTRUST_ADMIN',
        actorId: auth.data.userId,
        reason,
        decidedAt: nowIso,
      },
      bank: isAutoDelegated
        ? {
            stage: 'BANK',
            decision: 'AGREE',
            source: 'BANK_DELEGATION',
            actorId: null,
            reason: null,
            decidedAt: nowIso,
          }
        : (app.decisions?.bank ?? null),
    };

    state.inbox.unshift({
      id: `inb-dec-${Date.now()}`,
      applicationId: app.id,
      event:
        input.decision === 'APPROVE' ? 'REPORT_READY' : 'FINTRUST_DECLINED',
      reportId: report.id,
      createdAt: nowIso,
      readAt: null,
      title:
        input.decision === 'APPROVE'
          ? `Admin FinTrust đã duyệt & bàn giao hồ sơ ${app.id}`
          : `Admin FinTrust đã từ chối hồ sơ ${app.id}`,
      summary: `Trạng thái mới: ${app.status}`,
      targetScope: 'lender',
      organizationId: app.organizationId,
      assignedMemberId: app.assignedMemberId ?? null,
    });

    state.idempotency[idemKey] = { ...app };
    saveState(state);
    const hideFhsFloor = (auth.data.role as string) === 'LENDER_STAFF';
    return {
      ok: true,
      data: {
        ...app,
        fhsFloorAssessment: hideFhsFloor ? null : (app.fhsFloorAssessment ?? null),
      },
    };
  },

  async submitLenderDecision(
    applicationId: string,
    input: {
      decision: 'AGREE' | 'DECLINE';
      reason: string;
      reportVersionId: string;
    },
    idempotencyKey: string,
  ): Promise<V2Result<V2Application>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (
      auth.data.role !== 'LENDER_OWNER' &&
      auth.data.role !== 'LENDER_MANAGER' &&
      auth.data.role !== 'LENDER_STAFF'
    ) {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Tài khoản không có quyền quyết định hồ sơ tại tổ chức.',
        },
      };
    }
    const reason = input.reason.trim();
    if (!reason) {
      return {
        ok: false,
        error: {
          code: 'VALIDATION',
          message: 'Vui lòng nhập lý do quyết định.',
        },
      };
    }
    const state = loadState();
    const idemKey = `bank-dec:${applicationId}:${idempotencyKey}`;
    if (state.idempotency[idemKey]) {
      return { ok: true, data: state.idempotency[idemKey] as V2Application };
    }
    const app = state.applications.find((a) => a.id === applicationId);
    if (!app || !canLenderAccessApp(auth.data, app)) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ trong phạm vi quyền.' },
      };
    }
    if (app.disbursementMode === 'AUTO') {
      return {
        ok: false,
        error: {
          code: 'INVALID_STATE',
          message: 'Hồ sơ giải ngân tự động (AUTO) không cần nhân sự tổ chức duyệt thủ công.',
        },
      };
    }
    if (app.status !== 'PENDING_BANK_CONFIRMATION') {
      return {
        ok: false,
        error: {
          code: 'INVALID_STATE',
          message: `Hồ sơ đang ở trạng thái ${app.status}, chưa thể xác nhận phía tổ chức.`,
        },
      };
    }
    const report = state.reports.find((r) => r.applicationId === applicationId);
    if (!report) {
      return {
        ok: false,
        error: { code: 'REPORT_VIEW_REQUIRED', message: 'Chưa có báo cáo PDF.' },
      };
    }
    const currentVer = currentVersionOf(report);
    if (input.reportVersionId !== currentVer.pdfVersionId) {
      return {
        ok: false,
        error: {
          code: 'REPORT_VERSION_STALE',
          message: 'Phiên bản báo cáo đã thay đổi. Vui lòng xem lại bản mới nhất.',
        },
      };
    }
    const ackKey = makeAckKey(
      auth.data.userId,
      'lender',
      auth.data.organizationId,
      applicationId,
      currentVer.pdfVersionId,
    );
    if (!state.acknowledgements.some((a) => a.key === ackKey)) {
      return {
        ok: false,
        error: {
          code: 'REPORT_VIEW_REQUIRED',
          message: 'Cần mở báo cáo PDF và xác nhận đã xem trước khi quyết định.',
        },
      };
    }
    const nowIso = new Date().toISOString();
    app.status =
      input.decision === 'AGREE'
        ? 'AWAITING_TERMS_ACCEPTANCE'
        : 'BANK_DECLINED';
    app.publicReason = input.decision === 'DECLINE' ? reason : null;
    app.updatedAt = nowIso;
    app.decisions = {
      fintrust: app.decisions?.fintrust ?? null,
      bank: {
        stage: 'BANK',
        decision: input.decision,
        source: 'BANK_MEMBER',
        actorId: auth.data.userId,
        reason,
        decidedAt: nowIso,
      },
    };
    state.idempotency[idemKey] = { ...app };
    saveState(state);
    const hideFhsFloor = auth.data.role === 'LENDER_STAFF';
    return {
      ok: true,
      data: {
        ...app,
        fhsFloorAssessment: hideFhsFloor ? null : (app.fhsFloorAssessment ?? null),
      },
    };
  },

  async getLenderReceipt(applicationId: string): Promise<
    V2Result<{
      reference: string;
      amountVnd: number;
      accountMask: string;
      confirmedAt?: string;
    } | null>
  > {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    const state = loadState();
    const app = state.applications.find((a) => a.id === applicationId);
    if (!app || !canLenderAccessApp(auth.data, app)) {
      return { ok: true, data: null };
    }
    if (
      (app.status === 'DISBURSED' || app.status === 'SETTLED') &&
      app.payout?.reference
    ) {
      return {
        ok: true,
        data: {
          reference: app.payout.reference,
          amountVnd: app.payout.disbursedAmountVnd ?? app.amountVnd,
          accountMask: app.payout.accountMask ?? 'BIDV ****0001',
          confirmedAt: app.payout.confirmedAt ?? undefined,
        },
      };
    }
    return { ok: true, data: null };
  },

  async reconcileAdminPayout(
    applicationId: string,
    idempotencyKey: string,
  ): Promise<V2Result<V2Application>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (auth.data.role !== 'PLATFORM_ADMIN') {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Quản trị FinTrust được đối soát trạng thái giải ngân.',
        },
      };
    }
    const state = loadState();
    const idemKey = `reconcile:${applicationId}:${idempotencyKey}`;
    if (state.idempotency[idemKey]) {
      return { ok: true, data: state.idempotency[idemKey] as V2Application };
    }
    const app = state.applications.find((a) => a.id === applicationId);
    if (!app) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ.' },
      };
    }
    if (app.status !== 'PAYOUT_UNKNOWN') {
      return {
        ok: false,
        error: {
          code: 'INVALID_STATE',
          message: 'Chỉ đối soát hồ sơ đang ở trạng thái PAYOUT_UNKNOWN.',
        },
      };
    }
    const nowIso = new Date().toISOString();
    app.status = 'DISBURSED';
    app.updatedAt = nowIso;
    app.payout = {
      status: 'DISBURSED',
      disbursedAmountVnd: app.amountVnd,
      reference: app.payout?.reference ?? `FT-PAY-REC-${app.id.slice(-4)}`,
      accountMask: app.payout?.accountMask ?? 'BIDV ****0002',
      confirmedAt: nowIso,
    };
    state.idempotency[idemKey] = { ...app };
    saveState(state);
    return { ok: true, data: { ...app } };
  },

  async listInbox(): Promise<V2Result<V2InboxItem[]>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    const state = loadState();
    const visible = state.inbox.filter((item) => {
      if (auth.data.role === 'PLATFORM_ADMIN') {
        return item.targetScope === 'admin';
      }
      if (
        auth.data.role === 'LENDER_OWNER' ||
        auth.data.role === 'LENDER_MANAGER'
      ) {
        return (
          item.targetScope === 'lender' &&
          item.organizationId === auth.data.organizationId
        );
      }
      if (auth.data.role === 'LENDER_STAFF') {
        const expectedMemberId =
          auth.data.userId === HD_STAFF_USER_ID
            ? HD_STAFF_MEMBER_ID
            : auth.data.userId;
        return (
          item.targetScope === 'lender' &&
          item.organizationId === auth.data.organizationId &&
          item.assignedMemberId === expectedMemberId
        );
      }
      return false;
    });

    return {
      ok: true,
      data: visible.map(
        ({
          id,
          applicationId,
          event,
          reportId,
          createdAt,
          readAt,
          title,
          summary,
        }) => ({
          id,
          applicationId,
          event,
          reportId,
          createdAt,
          readAt,
          title,
          summary,
        }),
      ),
    };
  },

  async markInboxRead(inboxId: string): Promise<V2Result<V2InboxItem>> {
    const listRes = await this.listInbox();
    if (!listRes.ok) return listRes;
    if (!listRes.data.some((i) => i.id === inboxId)) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Không tìm thấy thông báo trong hộp thư của bạn.',
        },
      };
    }
    const state = loadState();
    const target = state.inbox.find((i) => i.id === inboxId)!;
    if (!target.readAt) {
      target.readAt = new Date().toISOString();
      saveState(state);
    }
    return {
      ok: true,
      data: {
        id: target.id,
        applicationId: target.applicationId,
        event: target.event,
        reportId: target.reportId,
        createdAt: target.createdAt,
        readAt: target.readAt,
        title: target.title,
        summary: target.summary,
      },
    };
  },

  async listBorrowerApplications(): Promise<V2Result<V2Application[]>> {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (auth.data.role !== 'BORROWER') {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ người vay mới được xem danh sách hồ sơ vay cá nhân.',
        },
      };
    }
    const state = loadState();
    return {
      ok: true,
      data: state.applications
        .filter((app) => app.id === FIXTURE_P06_APP_IDS.hdWaitingAssigned)
        .map((app) => ({ ...app })),
    };
  },

  async getBorrowerApplication(
    applicationId: string,
  ): Promise<
    V2Result<{
      application: V2Application;
      receipt: null;
    }>
  > {
    const auth = await requireActiveSession();
    if (!auth.ok) return auth;
    if (auth.data.role !== 'BORROWER') {
      return {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ người vay mới được xem chi tiết hồ sơ vay cá nhân.',
        },
      };
    }
    const state = loadState();
    const found = state.applications.find(
      (app) =>
        app.id === applicationId && app.id === FIXTURE_P06_APP_IDS.hdWaitingAssigned,
    );
    if (!found) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Không tìm thấy hồ sơ vay của bạn.',
        },
      };
    }
    return {
      ok: true,
      data: {
        application: { ...found },
        receipt: null,
      },
    };
  },
};

export function resetPhase06FixtureForTest(): void {
  simulatedPdfErrorRemaining = 0;
  const storage = ss();
  if (!storage) return;
  storage.removeItem(FIXTURE_P06_STORAGE_KEY);
}
