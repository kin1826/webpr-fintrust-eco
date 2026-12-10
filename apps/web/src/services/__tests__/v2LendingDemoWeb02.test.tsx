import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isLenderAnalysisNotice } from '../../types/v2Phase06';
import { v2AuthFixture } from '../v2AuthFixture';
import {
  FIXTURE_LENDING_DEMO_IDS,
  resetPhase06FixtureForTest,
  v2Phase06Fixture,
} from '../v2Phase06Fixture';
import {
  clearUserScopedCaches,
  writeStoredAuthToken,
} from '../v2SessionCache';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
}

async function loginFixture(email: string) {
  const res = await v2AuthFixture.login({
    email,
    password: 'fixture-password-123',
  });
  expect(res.ok).toBe(true);
  if (!res.ok) throw new Error('Fixture login failed');
  writeStoredAuthToken({
    token: res.data.token,
    expiresAt: res.data.expiresAt,
    userId: res.data.session.userId,
  });
}

beforeEach(() => {
  vi.stubGlobal('sessionStorage', new MemoryStorage());
  vi.stubGlobal('localStorage', new MemoryStorage());
  resetPhase06FixtureForTest();
  clearUserScopedCaches({ broadcast: false });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('WEB-02 Admin exception review, pre-handoff AnalysisNotice, and role-scoped PDF/decision', () => {
  it('shows AnalysisNotice and 404 report to Lender before Admin handoff, then hands off after Admin approval', async () => {
    const th2Id = FIXTURE_LENDING_DEMO_IDS.th2ContractFailPreHandoff;

    // 1. Before handoff: Lender Owner gets AnalysisNotice & 404 on report
    await loginFixture('user-hd-owner+demo@gmail.com');
    const preDetail = await v2Phase06Fixture.getLenderApplication(th2Id);
    expect(preDetail.ok).toBe(true);
    if (!preDetail.ok) return;
    expect(isLenderAnalysisNotice(preDetail.data)).toBe(true);
    if (isLenderAnalysisNotice(preDetail.data)) {
      expect(preDetail.data.message).toBe('FinTrust đang phân tích hồ sơ.');
    }
    const preReport = await v2Phase06Fixture.getApplicationReport('lender', th2Id);
    expect(preReport.ok).toBe(false);
    if (!preReport.ok) {
      expect(preReport.error.code).toBe('NOT_FOUND');
    }

    // 2. Admin reviews TH2 exception, marks PDF viewed, approves & hands off
    await loginFixture('user-admin+demo@gmail.com');
    const adminApp = await v2Phase06Fixture.getAdminApplication(th2Id);
    expect(adminApp.ok).toBe(true);
    if (!adminApp.ok) return;
    expect(adminApp.data.adjudication?.outcome).toBe('CONTRACT_FAIL');
    expect(adminApp.data.adjudication?.reasonCodes).toContain('CASH_FLOW');

    const adminRep = await v2Phase06Fixture.getApplicationReport('admin', th2Id);
    expect(adminRep.ok).toBe(true);
    if (!adminRep.ok) return;
    const ack = await v2Phase06Fixture.markReportVersionViewed(
      'admin',
      th2Id,
      adminRep.data.pdfVersionId,
    );
    expect(ack.ok).toBe(true);

    const dec = await v2Phase06Fixture.submitAdminDecision(
      th2Id,
      {
        decision: 'APPROVE',
        reason: 'Đã kiểm tra dòng tiền bổ sung, đồng ý bàn giao cho tổ chức.',
        reportVersionId: adminRep.data.pdfVersionId,
      },
      'w02-th2-approve',
    );
    expect(dec.ok).toBe(true);
    if (!dec.ok) return;
    expect(dec.data.status).toBe('PENDING_BANK_CONFIRMATION');
    expect(dec.data.lenderHandedOffAt).toBeTruthy();

    // 3. After handoff: Lender Owner sees full detail + GEMINI report
    await loginFixture('user-hd-owner+demo@gmail.com');
    const postDetail = await v2Phase06Fixture.getLenderApplication(th2Id);
    expect(postDetail.ok).toBe(true);
    if (!postDetail.ok) return;
    expect(isLenderAnalysisNotice(postDetail.data)).toBe(false);

    const postReport = await v2Phase06Fixture.getApplicationReport('lender', th2Id);
    expect(postReport.ok).toBe(true);
    if (postReport.ok) {
      expect(postReport.data.audience).toBe('LENDER');
      expect(postReport.data.source).toBe('GEMINI');
      expect(postReport.data.score).toBe(84);
    }
  });

  it('gives assigned LENDER_STAFF a reduced PDF and allows manual decision, while blocking manual decision on AUTO cases', async () => {
    const manualId = FIXTURE_LENDING_DEMO_IDS.manualStaffHandedOff;
    const autoId = FIXTURE_LENDING_DEMO_IDS.th1AutoDisbursed;

    // Owner assigns manual case to Staff first
    await loginFixture('user-hd-owner+demo@gmail.com');
    const assigned = await v2Phase06Fixture.assignLenderApplication(
      manualId,
      '30207c86-9e6c-53b4-a8e5-134209517589',
    );
    expect(assigned.ok).toBe(true);

    // Staff reads assigned manual case -> reduced PDF
    await loginFixture('user-hd-staff+demo@gmail.com');
    const staffRep = await v2Phase06Fixture.getApplicationReport('lender', manualId);
    expect(staffRep.ok).toBe(true);
    if (!staffRep.ok) return;
    expect(staffRep.data.audience).toBe('LENDER_STAFF');
    expect(staffRep.data.source).toBe('TEMPLATE_FALLBACK');
    expect(staffRep.data.score).toBeNull();
    expect(staffRep.data.components).toBeNull();

    const ack = await v2Phase06Fixture.markReportVersionViewed(
      'lender',
      manualId,
      staffRep.data.pdfVersionId,
    );
    expect(ack.ok).toBe(true);

    const staffDec = await v2Phase06Fixture.submitLenderDecision(
      manualId,
      {
        decision: 'AGREE',
        reason: 'Đã đối chiếu hồ sơ được phân công, đồng ý gửi điều khoản.',
        reportVersionId: staffRep.data.pdfVersionId,
      },
      'w02-staff-agree',
    );
    expect(staffDec.ok).toBe(true);
    if (staffDec.ok) {
      expect(staffDec.data.status).toBe('AWAITING_TERMS_ACCEPTANCE');
      expect(staffDec.data.decisions?.bank?.source).toBe('BANK_MEMBER');
    }

    // Owner cannot manually decide AUTO case
    await loginFixture('user-hd-owner+demo@gmail.com');
    const autoDec = await v2Phase06Fixture.submitLenderDecision(
      autoId,
      {
        decision: 'AGREE',
        reason: 'Thử duyệt thủ công trên gói AUTO',
        reportVersionId: 'b0000000-0000-4000-8000-00000000003d',
      },
      'w02-auto-block',
    );
    expect(autoDec.ok).toBe(false);
    if (!autoDec.ok) {
      expect(autoDec.error.code).toBe('INVALID_STATE');
    }
  });
});
