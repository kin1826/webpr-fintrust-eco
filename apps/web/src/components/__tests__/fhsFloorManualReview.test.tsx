import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  FhsFloorAssessmentBanner,
  FhsFloorBadge,
  formatFhsTierLabel,
  formatFloorComparison,
} from '../FhsFloorBadge';
import { v2AuthFixture } from '../../services/v2AuthFixture';
import {
  FIXTURE_P06_APP_IDS,
  resetPhase06FixtureForTest,
  v2Phase06Fixture,
} from '../../services/v2Phase06Fixture';
import type { V2FhsFloorAssessment } from '../../types/v2Phase06';

describe('FLOOR-MANUAL-REVIEW — FhsFloorBadge, FhsFloorAssessmentBanner & Role Visibility', () => {
  it('labels 0–49 FHS tier as "Yếu" (never "Xấu") and formats below-floor manual review clearly', () => {
    expect(formatFhsTierLabel(32)).toBe('Yếu');
    expect(formatFhsTierLabel(49)).toBe('Yếu');
    expect(formatFhsTierLabel(50)).toBe('Trung bình');
    expect(formatFhsTierLabel(70)).toBe('Khá');
    expect(formatFhsTierLabel(85)).toBe('Tốt');

    const belowFloor: V2FhsFloorAssessment = {
      score: 32,
      minFhs: 70,
      outcome: 'BELOW_FLOOR',
    };
    expect(formatFloorComparison(belowFloor)).toBe('32/100 so với 70/100');

    const badgeHtml = renderToStaticMarkup(
      <FhsFloorBadge assessment={belowFloor} />,
    );
    expect(badgeHtml).toContain('Dưới điểm sàn · Cần xét thủ công');
    expect(badgeHtml).toContain('32/100 so với 70/100');
    expect(badgeHtml).toContain('Yếu');
    expect(badgeHtml).not.toContain('Xấu');

    const bannerHtml = renderToStaticMarkup(
      <FhsFloorAssessmentBanner assessment={belowFloor} />,
    );
    expect(bannerHtml).toContain('Dưới điểm sàn · Cần xét thủ công');
    expect(bannerHtml).toContain('32/100');
    expect(bannerHtml).toContain('70/100');
    expect(bannerHtml).toContain('vẫn được nộp và chuyển sang xét duyệt thủ công');
    expect(bannerHtml).not.toContain('Xấu');
  });

  it('hides floor assessment when null (role-hidden by API) or NO_FLOOR', () => {
    expect(renderToStaticMarkup(<FhsFloorBadge assessment={null} />)).toBe('');
    expect(
      renderToStaticMarkup(
        <FhsFloorAssessmentBanner
          assessment={{ score: 65, minFhs: null, outcome: 'NO_FLOOR' }}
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
      expect(adminApp.data.fhsFloorAssessment).toEqual({
        score: 32,
        minFhs: 70,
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
    if (ownerApp.ok && 'fhsFloorAssessment' in ownerApp.data) {
      expect(ownerApp.data.fhsFloorAssessment).toEqual({
        score: 32,
        minFhs: 70,
        outcome: 'BELOW_FLOOR',
      });
    }

    // 3. Lender Staff has fhsFloorAssessment hidden (null) matching Backend hideFhsFloor: true
    await v2AuthFixture.login({
      email: 'user-hd-staff+demo@gmail.com',
      password: 'DemoPassword!1234',
    });
    const staffApp = await v2Phase06Fixture.getLenderApplication(
      FIXTURE_P06_APP_IDS.hdWaitingAssigned,
    );
    expect(staffApp.ok).toBe(true);
    if (staffApp.ok && 'fhsFloorAssessment' in staffApp.data) {
      expect(staffApp.data.fhsFloorAssessment).toBeNull();
    }
  });
});
