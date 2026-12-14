import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { CompareProvider } from '../../context/CompareContext';
import { SessionProvider } from '../../context/SessionContext';
import { ToastProvider } from '../../context/ToastContext';
import { V2PackageCard } from '../../components/V2PackageCard';
import { RegisterOrganizationPage } from '../../pages/auth/RegisterOrganizationPage';
import { LenderPackagesPanel } from '../../pages/portal/LenderPackagesPanel';
import {
  formatMinFtsLabel,
  getFtsBand,
  getFloorSourceLabel,
} from '../../utils/ftsFloor';
import { v2AuthFixture } from '../v2AuthFixture';
import { v2HttpPhase04Client } from '../v2Phase04Client';
import {
  resetPhase04FixtureForTest,
  v2Phase04Fixture,
} from '../v2Phase04Fixture';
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

beforeEach(() => {
  vi.stubGlobal('sessionStorage', new MemoryStorage());
  vi.stubGlobal('localStorage', new MemoryStorage());
  resetPhase04FixtureForTest();
  clearUserScopedCaches({ broadcast: false });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('v0.4 Lender FTS Floor helpers, client, fixture, and UI', () => {
  it('formats FTS bands, source labels, and minFts labels accurately', () => {
    expect(getFloorSourceLabel('DEMO_FALLBACK')).toBe('Gợi ý mô phỏng');
    expect(getFloorSourceLabel('AI_PROVIDER')).toBe('Gợi ý AI');
    expect(getFtsBand(85).label).toBe('Tốt');
    expect(getFtsBand(70).label).toBe('Khá');
    expect(getFtsBand(55).label).toBe('Trung bình');
    expect(getFtsBand(40).label).toBe('Yếu');
    expect(formatMinFtsLabel(70)).toBe('≥ 70/100');
    expect(formatMinFtsLabel(null)).toBe('Không đặt điểm sàn');
    expect(formatMinFtsLabel(undefined)).toBe('Không đặt điểm sàn');
  });

  it('wires HTTP client for suggestFtsFloor and createPackageVersion (suggested, manual, null floor)', async () => {
    writeStoredAuthToken({
      token: 'lender-bearer-token',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      userId: 'user-owner-1',
    });

    const fetchMock = vi.fn(
      async (_url: string, _init: { method: string; headers: Headers; body?: string }) => ({
        status: 200,
        json: async () => ({
          ok: true,
          data: {
            suggestedMinFts: 68,
            reason: 'Gợi ý mô phỏng theo hạn mức và kỳ hạn.',
            source: 'DEMO_FALLBACK',
            suggestionFingerprint: 'fp-abc-123',
          },
        }),
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const suggestRes = await v2HttpPhase04Client.lender.suggestFtsFloor({
      name: '  Vay tiêu dùng  ',
      productType: '  Tín chấp  ',
      minAmountVnd: 10_000_000,
      maxAmountVnd: 100_000_000,
      minTermMonths: 6,
      maxTermMonths: 24,
      annualInterestPct: 12,
      repaymentMethod: 'EQUAL_PRINCIPAL',
      conditions: '  Thu nhập ổn định  ',
    });
    expect(suggestRes.ok).toBe(true);

    // Suggested + confirmed floor (includes suggestionFingerprint)
    await v2HttpPhase04Client.lender.createPackageVersion(
      {
        packageId: null,
        name: 'Vay tiêu dùng',
        productType: 'Tín chấp',
        minAmountVnd: 10_000_000,
        maxAmountVnd: 100_000_000,
        minTermMonths: 6,
        maxTermMonths: 24,
        annualInterestPct: 12,
        repaymentMethod: 'EQUAL_PRINCIPAL',
        conditions: 'Thu nhập ổn định',
        minFts: 70,
        floorConfirmed: true,
        suggestionFingerprint: 'fp-abc-123',
      },
      'idem-floor-1',
    );

    // Manual + confirmed floor (omits suggestionFingerprint)
    await v2HttpPhase04Client.lender.createPackageVersion(
      {
        packageId: null,
        name: 'Vay nhập tay',
        productType: null,
        minAmountVnd: 10_000_000,
        maxAmountVnd: 50_000_000,
        minTermMonths: 6,
        maxTermMonths: 12,
        annualInterestPct: 14,
        repaymentMethod: 'AMORTIZED_FIXED',
        conditions: null,
        minFts: 62,
        floorConfirmed: true,
      },
      'idem-floor-2',
    );

    // No floor (minFts: null)
    await v2HttpPhase04Client.lender.createPackageVersion(
      {
        packageId: null,
        name: 'Vay không sàn',
        minAmountVnd: 10_000_000,
        maxAmountVnd: 50_000_000,
        minTermMonths: 6,
        maxTermMonths: 12,
        annualInterestPct: 15,
        repaymentMethod: 'AMORTIZED_FIXED',
        minFts: null,
      },
      'idem-floor-3',
    );

    expect(fetchMock).toHaveBeenCalledTimes(4);

    // Call 0: POST /lender/fts-floor/suggestions
    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/v2/lender/fts-floor/suggestions',
    );
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
    expect(
      (fetchMock.mock.calls[0][1].headers as Headers).get('Authorization'),
    ).toBe('Bearer lender-bearer-token');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body ?? '{}')).toEqual({
      name: 'Vay tiêu dùng',
      productType: 'Tín chấp',
      minAmountVnd: 10_000_000,
      maxAmountVnd: 100_000_000,
      minTermMonths: 6,
      maxTermMonths: 24,
      annualInterestPct: 12,
      repaymentMethod: 'EQUAL_PRINCIPAL',
      conditions: 'Thu nhập ổn định',
    });

    // Call 1: suggested + confirmed
    const body1 = JSON.parse(fetchMock.mock.calls[1][1].body ?? '{}');
    expect(body1.minFts).toBe(70);
    expect(body1.floorConfirmed).toBe(true);
    expect(body1.suggestionFingerprint).toBe('fp-abc-123');
    expect(body1.productType).toBe('Tín chấp');
    expect(body1.conditions).toBe('Thu nhập ổn định');

    // Call 2: manual + confirmed (no suggestionFingerprint)
    const body2 = JSON.parse(fetchMock.mock.calls[2][1].body ?? '{}');
    expect(body2.minFts).toBe(62);
    expect(body2.floorConfirmed).toBe(true);
    expect(body2.suggestionFingerprint).toBeUndefined();

    // Call 3: no floor
    const body3 = JSON.parse(fetchMock.mock.calls[3][1].body ?? '{}');
    expect(body3.minFts).toBeNull();
    expect(body3.floorConfirmed).toBeUndefined();
    expect(body3.suggestionFingerprint).toBeUndefined();
  });

  it('enforces floor confirmation, stale fingerprint detection, and publish persistence in fixture', async () => {
    const loginRes = await v2AuthFixture.login({
      email: 'user-hd-owner+demo@gmail.com',
      password: 'fixture-password-123',
    });
    expect(loginRes.ok).toBe(true);
    if (!loginRes.ok) return;
    writeStoredAuthToken({
      token: loginRes.data.token,
      expiresAt: loginRes.data.expiresAt,
      userId: loginRes.data.session.userId,
    });

    const baseInput = {
      name: 'Vay Tín Chấp Ưu Đãi',
      productType: 'Tín chấp',
      minAmountVnd: 20_000_000,
      maxAmountVnd: 200_000_000,
      minTermMonths: 6,
      maxTermMonths: 36,
      annualInterestPct: 11.5,
      repaymentMethod: 'AMORTIZED_FIXED' as const,
      conditions: 'Thu nhập ổn định',
    };

    const sug = await v2Phase04Fixture.suggestFtsFloor(baseInput);
    expect(sug.ok).toBe(true);
    if (!sug.ok) return;
    expect(sug.data.source).toBe('DEMO_FALLBACK');
    expect(sug.data.reason).toContain('hạn mức');
    expect(sug.data.suggestedMinFts).toBeGreaterThanOrEqual(0);
    expect(sug.data.suggestedMinFts).toBeLessThanOrEqual(100);

    // Rejects missing confirmation
    const unconfirmed = await v2Phase04Fixture.createPackageVersion(
      {
        packageId: null,
        ...baseInput,
        minFts: 70,
        floorConfirmed: false,
        suggestionFingerprint: sug.data.suggestionFingerprint,
      },
      'fix-unconf-1',
    );
    expect(unconfirmed.ok).toBe(false);
    if (!unconfirmed.ok) {
      expect(unconfirmed.error.code).toBe('VALIDATION');
    }

    // Rejects stale fingerprint when package params change
    const stale = await v2Phase04Fixture.createPackageVersion(
      {
        packageId: null,
        ...baseInput,
        maxAmountVnd: 350_000_000,
        minFts: 70,
        floorConfirmed: true,
        suggestionFingerprint: sug.data.suggestionFingerprint,
      },
      'fix-stale-1',
    );
    expect(stale.ok).toBe(false);
    if (!stale.ok) {
      expect(stale.error.code).toBe('FTS_SUGGESTION_STALE');
    }

    // Accepts edited floor with matching fingerprint + confirmation, then publishes
    const draft = await v2Phase04Fixture.createPackageVersion(
      {
        packageId: null,
        ...baseInput,
        minFts: 72,
        floorConfirmed: true,
        suggestionFingerprint: sug.data.suggestionFingerprint,
      },
      'fix-ok-1',
    );
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    expect(draft.data.minFts).toBe(72);

    const pub = await v2Phase04Fixture.publishPackageVersion(
      draft.data.packageVersionId,
      'fix-pub-1',
    );
    expect(pub.ok).toBe(true);
    if (!pub.ok) return;
    expect(pub.data.minFts).toBe(72);
    expect(pub.data.productType).toBe('Tín chấp');
    expect(pub.data.conditions).toBe('Thu nhập ổn định');
  });

  it('renders floor guidance on RegisterOrganizationPage, floor controls in LenderPackagesPanel, and minFts on V2PackageCard', () => {
    const wrap = (node: React.ReactNode, path = '/') =>
      renderToStaticMarkup(
        <MemoryRouter initialEntries={[path]}>
          <ToastProvider>
            <SessionProvider>
              <CompareProvider>{node}</CompareProvider>
            </SessionProvider>
          </ToastProvider>
        </MemoryRouter>,
      );

    const registerHtml = wrap(<RegisterOrganizationPage />, '/register');
    expect(registerHtml).toContain('Hướng dẫn điểm FTS và điểm sàn gói vay');
    expect(registerHtml).toContain('85–100 Tốt');
    expect(registerHtml).toContain('Gợi ý điểm sàn');

    const lenderPanelHtml = wrap(<LenderPackagesPanel />, '/lender/packages');
    expect(lenderPanelHtml).toContain('Điểm sàn sức khỏe tài chính (FTS)');
    expect(lenderPanelHtml).toContain('Gợi ý điểm sàn');
    expect(lenderPanelHtml).toContain('Chưa thiết lập điểm sàn');

    const cardWithFloor = wrap(
      <V2PackageCard
        pkg={{
          id: 'pkg-floor-1',
          organizationId: 'org-1',
          packageVersionId: 'ver-1',
          name: 'Gói Có Sàn',
          minAmountVnd: 10_000_000,
          maxAmountVnd: 100_000_000,
          minTermMonths: 6,
          maxTermMonths: 24,
          annualInterestPct: 12,
          repaymentMethod: 'EQUAL_PRINCIPAL',
          minFts: 70,
          organizationName: 'Ngân hàng Demo',
        }}
      />,
    );
    expect(cardWithFloor).toContain('≥ 70/100');

    const cardWithoutFloor = wrap(
      <V2PackageCard
        pkg={{
          id: 'pkg-no-floor-1',
          organizationId: 'org-1',
          packageVersionId: 'ver-2',
          name: 'Gói Không Sàn',
          minAmountVnd: 10_000_000,
          maxAmountVnd: 100_000_000,
          minTermMonths: 6,
          maxTermMonths: 24,
          annualInterestPct: 13,
          repaymentMethod: 'AMORTIZED_FIXED',
          minFts: null,
          organizationName: 'Ngân hàng Demo',
        }}
      />,
    );
    expect(cardWithoutFloor).toContain('Không đặt điểm sàn');
  });
});
