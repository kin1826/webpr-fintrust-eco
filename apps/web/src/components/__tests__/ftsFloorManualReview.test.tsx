import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  FtsFloorAssessmentBanner,
  FtsFloorBadge,
  formatFtsTierLabel,
  formatFloorComparison,
} from '../FtsFloorBadge';
import { v2AuthFixture } from '../../services/v2AuthFixture';
import {
  FIXTURE_P06_APP_IDS,
  resetPhase06FixtureForTest,
  v2Phase06Fixture,
} from '../../services/v2Phase06Fixture';
import type { V2FtsFloorAssessment } from '../../types/v2Phase06';

describe('FLOOR-MANUAL-REVIEW — FtsFloorBadge, FtsFloorAssessmentBanner & Role Visibility', () => {
  it('labels 0–49 FTS tier as "Yếu" (never "Xấu") and formats below-floor manual review clearly', () => {
    expect(formatFtsTierLabel(32)).toBe('Yếu');
    expect(formatFtsTierLabel(49)).toBe('Yếu');
    expect(formatFtsTierLabel(50)).toBe('Trung bình');
    expect(formatFtsTierLabel(70)).toBe('Khá');
    expect(formatFtsTierLabel(85)).toBe('Tốt');

    const belowFloor: V2FtsFloorAssessment = {
      score: 32,
      minFts: 70,
      outcome: 'BELOW_FLOOR',
    };
    expect(formatFloorComparison(belowFloor)).toBe('32/100 so với 70/100');

    const badgeHtml = renderToStaticMarkup(
      <FtsFloorBadge assessment={belowFloor} />,
    );
    expect(badgeHtml).toContain('Dưới điểm sàn · Cần xét thủ công');
    expect(badgeHtml).toContain('32/100 so với 70/100');
    expect(badgeHtml).toContain('Yếu');
    expect(badgeHtml).not.toContain('Xấu');

    const bannerHtml = renderToStaticMarkup(
      <FtsFloorAssessmentBanner assessment={belowFloor} />,
    );
    expect(bannerHtml).toContain('Dưới điểm sàn · Cần xét thủ công');
    expect(bannerHtml).toContain('32/100');
    expect(bannerHtml).toContain('70/100');
    expect(bannerHtml).toContain('vẫn được nộp và chuyển sang xét duyệt thủ công');
    expect(bannerHtml).not.toContain('Xấu');
  });

  it('hides floor assessment when null (role-hidden by API) or NO_FLOOR', () => {
    expect(renderToStaticMarkup(<FtsFloorBadge assessment={null} />)).toBe('');
    expect(
      renderToStaticMarkup(
        <FtsFloorAssessmentBanner
          assessment={{ score: 65, minFts: null, outcome: 'NO_FLOOR' }}
        />,
      ),
    ).toBe('');
  });

  it('shows 32/100 vs 70/100 BELOW_FLOOR for Admin & Lender Owner/Manager, but hides it for Lender Staff', async () => {
    resetPhase06FixtureForTest();

    // 1. Admin sees 32 vs 70 BELOW_FLOOR
    await v2AuthFixture.login({
      email: 'user-admin+demo@gmail.com',
      password: 'DemoPassword!1234',
    });
    const adminApp = await v2Phase06Fixture.getAdminApplication(
      FIXTURE_P06_APP_IDS.hdWaitingAssigned,
    );
    expect(adminApp.ok).toBe(true);
    if (adminApp.ok) {
      expect(adminApp.data.ftsFloorAssessment).toEqual({
        score: 32,
        minFts: 70,
        outcome: 'BELOW_FLOOR',
      });
    }

    // 2. Lender Owner sees 32 vs 70 BELOW_FLOOR
    await v2AuthFixture.login({
      email: 'user-hd-owner+demo@gmail.com',
      password: 'DemoPassword!1234',
    });
    const ownerApp = await v2Phase06Fixture.getLenderApplication(
      FIXTURE_P06_APP_IDS.hdWaitingAssigned,
    );
    expect(ownerApp.ok).toBe(true);
    if (ownerApp.ok && 'ftsFloorAssessment' in ownerApp.data) {
      expect(ownerApp.data.ftsFloorAssessment).toEqual({
        score: 32,
        minFts: 70,
        outcome: 'BELOW_FLOOR',
      });
    }

    // 3. Lender Staff has ftsFloorAssessment hidden (null) matching Backend hideFtsFloor: true
    await v2AuthFixture.login({
      email: 'user-hd-staff+demo@gmail.com',
      password: 'DemoPassword!1234',
    });
    const staffApp = await v2Phase06Fixture.getLenderApplication(
      FIXTURE_P06_APP_IDS.hdWaitingAssigned,
    );
    expect(staffApp.ok).toBe(true);
    if (staffApp.ok && 'ftsFloorAssessment' in staffApp.data) {
      expect(staffApp.data.ftsFloorAssessment).toBeNull();
    }
  });
});
