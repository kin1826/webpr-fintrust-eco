import { useCallback, useEffect, useMemo, useState } from 'react';
import { PublicLayout } from '../../layouts/PublicLayout';
import { useEditorialReveal } from '../../hooks/useEditorialReveal';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import type { V2PublicOrganizationBrand, V2PublicPackage } from '../../types/v2Phase04';
import {
  INITIAL_LENDER_FILTERS,
  buildPublicLenderSummaries,
  computePlatformPublicStats,
  filterAndSortLenders,
  type LenderFilterState,
} from './lenders/lendersData';
import {
  LenderMarketplaceSection,
  LendersHeroSection,
  PlatformStatisticsBand,
} from './lenders/LenderMarketplaceSections';
import {
  FinalCtaBannerSection,
  PartnerBenefitsBentoSection,
  PartnerOnboardingSection,
  TechnologyShowcaseSection,
  TrustTransparencySection,
} from './lenders/LenderPartnerSections';
import '../../styles/lenders-page.css';

export function LenderDirectoryPage() {
  const [packages, setPackages] = useState<V2PublicPackage[]>([]);
  const [brands, setBrands] = useState<V2PublicOrganizationBrand[]>([]);
  const [filters, setFilters] = useState<LenderFilterState>(
    INITIAL_LENDER_FILTERS,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const pageReveal = useEditorialReveal(!loading && packages.length);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [pkgRes, brandRes] = await Promise.all([
      v2Phase04Client.public.listPackages({ sort: 'RATE_ASC' }),
      v2Phase04Client.public.listOrganizationBrands(),
    ]);

    if (!pkgRes.ok) {
      setError(pkgRes.error.message);
      setLoading(false);
      return;
    }

    setPackages(pkgRes.data);
    setBrands(brandRes.ok ? brandRes.data : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const lenders = useMemo(
    () => buildPublicLenderSummaries(packages, brands),
    [packages, brands],
  );

  const filteredLenders = useMemo(
    () => filterAndSortLenders(lenders, filters),
    [lenders, filters],
  );

  const platformStats = useMemo(
    () => computePlatformPublicStats(lenders, packages),
    [lenders, packages],
  );

  const scrollToId = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const reduced = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    el.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  return (
    <PublicLayout>
      <div
        ref={pageReveal.ref}
        className="ft-lp-page"
        data-reveal-block="lenders-landing"
        data-reveal-state={pageReveal.state}
      >
        {/* 01. Hero Section */}
        <LendersHeroSection
          onExploreClick={() => scrollToId('lenders-marketplace')}
        />

        {/* 02. Platform Statistics */}
        <PlatformStatisticsBand stats={platformStats} loading={loading} />

        {/* 03. Lending Organization Marketplace */}
        <LenderMarketplaceSection
          lenders={filteredLenders}
          totalCount={lenders.length}
          loading={loading}
          error={error}
          filters={filters}
          onChangeFilters={(patch) =>
            setFilters((prev) => ({ ...prev, ...patch }))
          }
          onResetFilters={() => setFilters(INITIAL_LENDER_FILTERS)}
          onRetry={() => void loadDirectory()}
        />

        {/* 04. Trust & Transparency */}
        <TrustTransparencySection />

        {/* 05. Partner Benefits & Flat 3-Card Bento Grid */}
        <PartnerBenefitsBentoSection
          onScrollToOnboarding={() => scrollToId('partner-onboarding')}
        />

        {/* 06. Technology Showcase */}
        <TechnologyShowcaseSection />

        {/* 07. Partner Onboarding Process */}
        <PartnerOnboardingSection />

        {/* 08. Final Call To Action */}
        <FinalCtaBannerSection
          onExploreClick={() => scrollToId('lenders-marketplace')}
        />
      </div>
    </PublicLayout>
  );
}
